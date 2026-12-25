import type { EntityAction, RunStatus } from "@/generated/agent-os"
import type { RunEvent, RunQuestion } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"

import { failedRunText } from "./run-display"
import { toolLabel } from "./tool-labels"

export interface ThreadEntry {
  runId: string
  event: RunEvent
}

export interface Step {
  callId: string
  toolName: string
  label: string
  state: "running" | "done" | "error"
  durationMs: number | null
}

export type ProposalOutcome = "Acceptée" | "Refusée" | "Remplacée"
export type ApprovalOutcome = "Autorisé" | "Refusé"

export type ThreadItem =
  | { kind: "steps"; steps: readonly Step[] }
  | { kind: "text"; markdown: string }
  | { kind: "entity"; entity: string; id: string; action: EntityAction }
  | {
      kind: "proposal"
      question: string
      title: string
      lines: readonly string[]
      outcome: ProposalOutcome | null
    }
  | { kind: "questionnaire"; questions: readonly RunQuestion[] }
  | {
      kind: "approval"
      approvalId: string
      toolName: string
      arguments: string
      reason: string | null
      outcome: ApprovalOutcome | null
    }
  | { kind: "status"; status: "queued" | "failed" | "interrupted"; text: string }
  | { kind: "telegram" }
  | { kind: "follow-up" }

const MARKER_KINDS = ["status", "telegram", "follow-up"] as const

/** Ligne du fil qui ne vient pas de l'agent : un statut ou un séparateur. */
export type MarkerItem = Extract<ThreadItem, { kind: (typeof MARKER_KINDS)[number] }>
/** Pièce de la réponse de l'agent, regroupée entre deux marqueurs. */
export type MessageItem = Exclude<ThreadItem, MarkerItem>

export const isMarkerItem = (item: ThreadItem): item is MarkerItem =>
  MARKER_KINDS.some((kind) => kind === item.kind)

export type PendingInput =
  | { kind: "none" }
  | { kind: "question"; question: string }
  | { kind: "questionnaire" }
  | { kind: "approval"; approvalId: string }
  | { kind: "follow-up" }

export interface Thread {
  items: readonly ThreadItem[]
  status: RunStatus | null
  pending: PendingInput
}

interface ThreadContext {
  quotaResetsAt: Date | null
}

interface Accumulator {
  readonly items: readonly ThreadItem[]
  readonly status: RunStatus | null
  // Dernière question ou dernier accord posé : il ne compte que tant que le run attend.
  readonly prompt: PendingInput | null
  readonly runId: string | null
  readonly toolStartedAt: Readonly<Record<string, number>>
}

const NO_INPUT: PendingInput = { kind: "none" }

const PROPOSAL_HEADER = "Proposition"
const PROPOSAL_OPTIONS = ["Accepter", "Refuser"] as const
const WRITE_LINE_PREFIX = "- "

/** Une proposition d'écriture (ADR-027) : en-tête `Proposition`, options `Accepter` et `Refuser` dans un ordre quelconque. */
export function parseProposal(
  question: RunQuestion,
): { title: string; lines: readonly string[] } | null {
  const isProposal =
    question.header === PROPOSAL_HEADER &&
    question.options.length === PROPOSAL_OPTIONS.length &&
    PROPOSAL_OPTIONS.every((label) => question.options.some((option) => option.label === label))
  if (!isProposal) {
    return null
  }

  const [title = "", ...rest] = question.question.split("\n")

  return {
    title,
    lines: rest
      .filter((line) => line.startsWith(WRITE_LINE_PREFIX))
      .map((line) => line.slice(WRITE_LINE_PREFIX.length)),
  }
}

// Le texte qu'un agent écrit juste avant un appel d'outil peut être rendu en réflexion et ne jamais
// arriver : le détail voyage dans la description d'« Accepter », seule partie transmise à coup sûr.
const proposalDetail = (question: RunQuestion): string | null => {
  const detail =
    question.options.find((option) => option.label === PROPOSAL_OPTIONS[0])?.description ?? ""

  return detail.split("\n").some((line) => line.trimStart().startsWith(WRITE_LINE_PREFIX))
    ? detail
    : null
}

const statusItem = (
  event: Extract<RunEvent, { type: "status" }>,
  context: ThreadContext,
): ThreadItem | null => {
  switch (event.status) {
    case "queued":
      return {
        kind: "status",
        status: "queued",
        text: "En file : il démarre dès qu'une session se libère",
      }
    case "failed":
      return {
        kind: "status",
        status: "failed",
        text: `${failedRunText(event.failureReason, context.quotaResetsAt)} · son bouton en lance un nouveau`,
      }
    case "interrupted":
      return {
        kind: "status",
        status: "interrupted",
        text: "Arrêté depuis l'admin · son bouton en lance un nouveau",
      }
    case "running":
    case "waiting":
    case "done":
      return null
    default:
      return assertNever(event.status)
  }
}

const makeStep = (
  event: Extract<RunEvent, { type: "tool" }>,
  state: Step["state"],
  durationMs: number | null,
): Step => ({
  callId: event.callId,
  toolName: event.name,
  label: toolLabel(event.name),
  state,
  durationMs,
})

const appendStep = (items: readonly ThreadItem[], step: Step): readonly ThreadItem[] => {
  const last = items.at(-1)

  return last?.kind === "steps"
    ? [...items.slice(0, -1), { kind: "steps", steps: [...last.steps, step] }]
    : [...items, { kind: "steps", steps: [step] }]
}

const settleStep = (
  items: readonly ThreadItem[],
  callId: string,
  settle: (step: Step) => Step,
): readonly ThreadItem[] =>
  items.map((item) =>
    item.kind === "steps"
      ? { ...item, steps: item.steps.map((step) => (step.callId === callId ? settle(step) : step)) }
      : item,
  )

const applyTool = (acc: Accumulator, event: Extract<RunEvent, { type: "tool" }>): Accumulator => {
  const at = Date.parse(event.at)

  switch (event.phase) {
    case "started":
      return {
        ...acc,
        items: appendStep(acc.items, makeStep(event, "running", null)),
        toolStartedAt: { ...acc.toolStartedAt, [event.callId]: at },
      }
    case "finished": {
      const state = event.isError === true ? "error" : "done"
      const startedAt = acc.toolStartedAt[event.callId]
      const durationMs = startedAt === undefined ? null : at - startedAt
      const known = acc.items.some(
        (item) => item.kind === "steps" && item.steps.some((step) => step.callId === event.callId),
      )

      return {
        ...acc,
        items: known
          ? settleStep(acc.items, event.callId, (step) => ({ ...step, state, durationMs }))
          : appendStep(acc.items, makeStep(event, state, durationMs)),
      }
    }
    default:
      return assertNever(event.phase)
  }
}

// Les `text` d'agent-os sont des morceaux d'un même flux : ils se concatènent tels quels.
const applyText = (acc: Accumulator, text: string): Accumulator => {
  const last = acc.items.at(-1)

  return {
    ...acc,
    items:
      last?.kind === "text"
        ? [...acc.items.slice(0, -1), { kind: "text", markdown: `${last.markdown}${text}` }]
        : [...acc.items, { kind: "text", markdown: text }],
  }
}

type AnswerOut = Extract<RunEvent, { type: "answer" }>["answers"][string]

export const CHOICE_OUTCOMES = {
  Accepter: "Acceptée",
  Refuser: "Refusée",
} as const satisfies Record<(typeof PROPOSAL_OPTIONS)[number], ProposalOutcome>

// Une réponse tapée vaut correction : la proposition est remplacée, sans attendre la suivante.
// Un choix hors des deux options ne la tranche pas.
const proposalOutcomeOf = (answer: AnswerOut): ProposalOutcome | null => {
  switch (answer.kind) {
    case "choice": {
      const label = PROPOSAL_OPTIONS.find((option) => answer.labels.includes(option))
      return label === undefined ? null : CHOICE_OUTCOMES[label]
    }
    case "text":
      return "Remplacée"
    default:
      return assertNever(answer)
  }
}

// Une réponse tranche la question en attente (un run n'en attend qu'une à la fois) : sa clé est le texte de la question.
const applyAnswer = (
  acc: Accumulator,
  answers: Readonly<Record<string, AnswerOut>>,
): Accumulator => {
  const index = acc.items.findLastIndex(
    (item) =>
      item.kind === "proposal" && item.outcome === null && Object.hasOwn(answers, item.question),
  )
  const target = acc.items[index]
  const answer = target?.kind === "proposal" ? answers[target.question] : undefined
  const outcome = answer === undefined ? null : proposalOutcomeOf(answer)

  return {
    ...acc,
    items:
      outcome === null
        ? acc.items
        : acc.items.map((item, i) =>
            i === index && item.kind === "proposal" ? { ...item, outcome } : item,
          ),
    prompt: null,
  }
}

const applyDecision = (
  acc: Accumulator,
  event: Extract<RunEvent, { type: "decision" }>,
): Accumulator => {
  const known = acc.items.some(
    (item) => item.kind === "approval" && item.approvalId === event.approvalId,
  )
  if (!known) return acc

  const outcome: ApprovalOutcome = event.decision === "approve" ? "Autorisé" : "Refusé"

  return {
    ...acc,
    items: acc.items.map((item) =>
      item.kind === "approval" && item.approvalId === event.approvalId
        ? { ...item, outcome }
        : item,
    ),
    prompt:
      acc.prompt?.kind === "approval" && acc.prompt.approvalId === event.approvalId
        ? null
        : acc.prompt,
  }
}

const applyQuestion = (acc: Accumulator, questions: readonly RunQuestion[]): Accumulator => {
  const single = questions.length === 1 ? questions[0] : undefined
  const proposal = single === undefined ? null : parseProposal(single)
  const detail = single === undefined || proposal === null ? null : proposalDetail(single)
  const items: readonly ThreadItem[] =
    detail === null ? acc.items : [...acc.items, { kind: "text", markdown: detail }]

  const item: ThreadItem =
    single !== undefined && proposal !== null
      ? { kind: "proposal", question: single.question, ...proposal, outcome: null }
      : { kind: "questionnaire", questions }
  const prompt: PendingInput =
    single === undefined
      ? { kind: "questionnaire" }
      : { kind: "question", question: single.question }

  return { ...acc, items: [...items, item], prompt }
}

const applyStatus = (
  acc: Accumulator,
  event: Extract<RunEvent, { type: "status" }>,
  context: ThreadContext,
): Accumulator => {
  // Le statut suivant remplace la ligne de statut précédente, qui clôt le fil.
  const base = acc.items.at(-1)?.kind === "status" ? acc.items.slice(0, -1) : acc.items
  const line = statusItem(event, context)

  return {
    ...acc,
    items: line === null ? base : [...base, line],
    status: event.status,
    // Un run qui repart a reçu sa réponse : l'invite d'avant n'attend plus rien.
    prompt: event.status === "waiting" ? acc.prompt : null,
  }
}

const applyEvent = (acc: Accumulator, event: RunEvent, context: ThreadContext): Accumulator => {
  switch (event.type) {
    case "status":
      return applyStatus(acc, event, context)
    case "text":
      return applyText(acc, event.text)
    case "question":
      return applyQuestion(acc, event.questions)
    case "answer":
      return applyAnswer(acc, event.answers)
    case "decision":
      return applyDecision(acc, event)
    case "approval":
      return {
        ...acc,
        items: [
          ...acc.items,
          {
            kind: "approval",
            approvalId: event.approvalId,
            toolName: event.toolName,
            arguments: event.arguments,
            reason: event.decisionReason,
            outcome: null,
          },
        ],
        prompt: { kind: "approval", approvalId: event.approvalId },
      }
    case "tool":
      return applyTool(acc, event)
    case "entity":
      return {
        ...acc,
        items: [
          ...acc.items,
          { kind: "entity", entity: event.entity, id: event.id, action: event.action },
        ],
      }
    case "end":
      return acc
    default:
      return assertNever(event)
  }
}

const applyEntry = (acc: Accumulator, entry: ThreadEntry, context: ThreadContext): Accumulator => {
  const resumed =
    acc.runId !== null && acc.runId !== entry.runId
      ? { ...acc, items: [...acc.items, { kind: "follow-up" } satisfies ThreadItem] }
      : acc

  return applyEvent({ ...resumed, runId: entry.runId }, entry.event, context)
}

const pendingOf = ({ status, prompt }: Accumulator): PendingInput => {
  switch (status) {
    case "waiting":
      return prompt ?? NO_INPUT
    case "done":
      return { kind: "follow-up" }
    case "queued":
    case "running":
    case "failed":
    case "interrupted":
    case null:
      return NO_INPUT
    default:
      return assertNever(status)
  }
}

export function reduceThread(entries: readonly ThreadEntry[], context: ThreadContext): Thread {
  const acc = entries.reduce<Accumulator>((current, entry) => applyEntry(current, entry, context), {
    items: [],
    status: null,
    prompt: null,
    runId: null,
    toolStartedAt: {},
  })
  const pending = pendingOf(acc)

  return {
    // Le message sur Telegram se place sous l'élément en attente de réponse.
    items:
      acc.status === "waiting" && pending.kind !== "none"
        ? [...acc.items, { kind: "telegram" }]
        : acc.items,
    status: acc.status,
    pending,
  }
}
