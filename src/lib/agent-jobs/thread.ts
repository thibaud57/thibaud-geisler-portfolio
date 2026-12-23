import type { EntityAction, RunStatus } from "@/generated/agent-os"
import type { RunEvent, RunQuestion } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import {
  closedStateOf,
  closeRunning,
  tasksAsOf,
  toRunTask,
  type RunAgent,
  type RunTask,
  type RunTimes,
} from "@/lib/dev/run-progress"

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

// Une même demande peut revenir : son rang parmi les identiques, absent pour la première
interface Repeatable {
  rank?: number
}

export type ThreadItem =
  | { kind: "steps"; steps: readonly Step[] }
  | { kind: "text"; markdown: string }
  | { kind: "entity"; entity: string; id: string; action: EntityAction }
  | ({
      kind: "proposal"
      question: string
      title: string
      lines: readonly string[]
      outcome: ProposalOutcome | null
    } & Repeatable)
  | ({ kind: "questionnaire"; questions: readonly RunQuestion[] } & Repeatable)
  | ({
      kind: "approval"
      approvalId: string
      toolName: string
      arguments: string
      reason: string | null
      outcome: ApprovalOutcome | null
    } & Repeatable)
  // Heures du run entier : la durée affichée en regard de la liste s'en déduit
  | ({ kind: "tasks"; tasks: readonly RunTask[] } & RunTimes)
  | { kind: "agents"; agents: readonly RunAgent[] }
  | { kind: "image"; runId: string; attachmentId: string; caption: string }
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

const PROMPT_KINDS = ["proposal", "questionnaire", "approval"] as const

/** Demande qui attend une réponse du propriétaire. */
export type PromptItem = Extract<ThreadItem, { kind: (typeof PROMPT_KINDS)[number] }>

export const isPromptItem = (item: ThreadItem): item is PromptItem =>
  PROMPT_KINDS.some((kind) => kind === item.kind)

// Ce qu'une demande demande : le texte de ses questions, ou l'identifiant de l'accord
const promptSubjectOf = (item: PromptItem): string => {
  switch (item.kind) {
    case "proposal":
      return item.question
    case "questionnaire":
      return JSON.stringify(item.questions.map(({ question }) => question))
    case "approval":
      return item.approvalId
    default:
      return assertNever(item)
  }
}

/** Clé de la carte d'une demande : ce qu'elle a retenu d'une réponse ne passe pas à la suivante. */
export const promptCardKeyOf = (item: PromptItem): string =>
  `${item.kind}:${item.rank ?? 0}:${promptSubjectOf(item)}`

const appendPrompt = (items: readonly ThreadItem[], prompt: PromptItem): readonly ThreadItem[] => {
  const rank = items.filter(
    (item) =>
      isPromptItem(item) &&
      item.kind === prompt.kind &&
      promptSubjectOf(item) === promptSubjectOf(prompt),
  ).length

  return [...items, rank === 0 ? prompt : { ...prompt, rank }]
}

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
  /** Liste de tâches de la session d'un run de dev, vide ailleurs. */
  tasks: readonly RunTask[]
  /** Sous-agents de la session d'un run de dev, vide ailleurs. */
  agents: readonly RunAgent[]
}

export interface ThreadStatusTexts {
  queued: string
  failed: (failedText: string) => string
  interrupted: string
}

export interface ThreadContext {
  quotaResetsAt: Date | null
  /** Run de dev : tâches, sous-agents, images et messages séparés, avec ses propres lignes d'état. */
  dev?: { statusTexts: ThreadStatusTexts }
}

const JOB_STATUS_TEXTS: ThreadStatusTexts = {
  queued: "En file : il démarre dès qu'une session se libère",
  failed: (failedText) => `${failedText} · son bouton en lance un nouveau`,
  interrupted: "Arrêté depuis l'admin · son bouton en lance un nouveau",
}

interface Accumulator {
  readonly items: readonly ThreadItem[]
  readonly status: RunStatus | null
  // Dernière question ou dernier accord posé : il ne compte que tant que le run attend.
  readonly prompt: PendingInput | null
  readonly runId: string | null
  readonly toolStartedAt: Readonly<Record<string, number>>
  readonly tasks: readonly RunTask[]
  readonly agents: readonly RunAgent[]
}

export const NO_INPUT: PendingInput = { kind: "none" }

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

const statusItem = (
  event: Extract<RunEvent, { type: "status" }>,
  { quotaResetsAt, dev }: ThreadContext,
): ThreadItem | null => {
  const { statusTexts } = dev ?? { statusTexts: JOB_STATUS_TEXTS }
  switch (event.status) {
    case "queued":
      return { kind: "status", status: "queued", text: statusTexts.queued }
    case "failed":
      return {
        kind: "status",
        status: "failed",
        text: statusTexts.failed(failedRunText(event.failureReason, quotaResetsAt)),
      }
    case "interrupted":
      return { kind: "status", status: "interrupted", text: statusTexts.interrupted }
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

const elapsedSince = (startedAt: number | undefined, at: number): number | null =>
  startedAt === undefined ? null : at - startedAt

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
      const durationMs = elapsedSince(acc.toolStartedAt[event.callId], at)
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

const applyAgent = (acc: Accumulator, event: Extract<RunEvent, { type: "agent" }>): Accumulator => {
  const at = Date.parse(event.at)
  const agent = { id: event.agentId, label: event.label }

  switch (event.phase) {
    case "started":
      return {
        ...acc,
        agents: [...acc.agents, { ...agent, state: "running", durationMs: null }],
        toolStartedAt: { ...acc.toolStartedAt, [event.agentId]: at },
      }
    case "finished": {
      const finished: RunAgent = {
        ...agent,
        state: event.isError === true ? "error" : "done",
        durationMs: elapsedSince(acc.toolStartedAt[event.agentId], at),
      }
      const known = acc.agents.some(({ id }) => id === event.agentId)

      return {
        ...acc,
        agents: known
          ? acc.agents.map((other) => (other.id === event.agentId ? finished : other))
          : [...acc.agents, finished],
      }
    }
    default:
      return assertNever(event.phase)
  }
}

/** Rang du texte que ce bloc prolonge, -1 s'il en ouvre un. */
const continuedTextIndex = (
  items: readonly ThreadItem[],
  startsMessage: boolean,
  dev: boolean,
): number => {
  if (!dev) return items.at(-1)?.kind === "text" ? items.length - 1 : -1
  // Une image ou un sous-agent arrivé entre deux blocs ne coupe pas le message
  return startsMessage ? -1 : items.findLastIndex((item) => item.kind === "text")
}

// Les `text` d'agent-os sont des morceaux d'un même flux : ils se concatènent tels quels.
const applyText = (
  acc: Accumulator,
  { text, startsMessage }: Extract<RunEvent, { type: "text" }>,
  { dev }: ThreadContext,
): Accumulator => {
  const index = continuedTextIndex(acc.items, startsMessage, dev !== undefined)
  const continued = acc.items[index]

  return {
    ...acc,
    items:
      continued?.kind === "text"
        ? acc.items.map((item, i) =>
            i === index ? { kind: "text", markdown: `${continued.markdown}${text}` } : item,
          )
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

  const item: PromptItem =
    single !== undefined && proposal !== null
      ? { kind: "proposal", question: single.question, ...proposal, outcome: null }
      : { kind: "questionnaire", questions }
  const prompt: PendingInput =
    single === undefined
      ? { kind: "questionnaire" }
      : { kind: "question", question: single.question }

  return { ...acc, items: appendPrompt(acc.items, item), prompt }
}

const applyStatus = (
  acc: Accumulator,
  event: Extract<RunEvent, { type: "status" }>,
  context: ThreadContext,
): Accumulator => {
  // Le statut suivant remplace la ligne de statut précédente, qui clôt le fil.
  const base = acc.items.at(-1)?.kind === "status" ? acc.items.slice(0, -1) : acc.items
  // Une relance repart dans un nouveau processus : les sous-agents de la tentative close n'auront jamais de fin
  const restarted = closedStateOf(acc.status) !== null && closedStateOf(event.status) === null
  const line = statusItem(event, context)

  return {
    ...acc,
    items: line === null ? base : [...base, line],
    agents: restarted ? acc.agents.map((agent) => closeRunning(agent, "stopped")) : acc.agents,
    status: event.status,
    // Un run qui repart a reçu sa réponse : l'invite d'avant n'attend plus rien.
    prompt: event.status === "waiting" ? acc.prompt : null,
  }
}

// Une image accompagne la question qui la suit : la réponse la retire avec elle.
const withoutImages = (acc: Accumulator): Accumulator => ({
  ...acc,
  items: acc.items.filter((item) => item.kind !== "image"),
})

const applyEvent = (
  acc: Accumulator,
  { runId, event }: ThreadEntry,
  context: ThreadContext,
): Accumulator => {
  switch (event.type) {
    case "status":
      return applyStatus(acc, event, context)
    case "text":
      return applyText(acc, event, context)
    case "question":
      return applyQuestion(acc, event.questions)
    case "answer":
      return applyAnswer(withoutImages(acc), event.answers)
    case "decision":
      return applyDecision(acc, event)
    case "approval":
      return {
        ...acc,
        items: appendPrompt(acc.items, {
          kind: "approval",
          approvalId: event.approvalId,
          toolName: event.toolName,
          arguments: event.arguments,
          reason: event.decisionReason,
          outcome: null,
        }),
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
    case "todo":
      // Vide, elle efface : agent-os n'en écrit une qu'à la relance sur une session neuve
      return context.dev ? { ...acc, tasks: event.tasks.map(toRunTask) } : acc
    case "agent":
      return context.dev ? applyAgent(acc, event) : acc
    case "image":
      return context.dev
        ? {
            ...acc,
            items: [
              ...acc.items,
              {
                kind: "image",
                runId,
                attachmentId: event.attachmentId,
                caption: event.caption,
              },
            ],
          }
        : acc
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

  return applyEvent({ ...resumed, runId: entry.runId }, entry, context)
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

/** Rang de la question ou de l'accord que le run attend, -1 sans attente : les cartes d'avant ne reçoivent plus de réponse. */
export const pendingIndexOf = (items: readonly ThreadItem[], pending: PendingInput): number => {
  switch (pending.kind) {
    case "question":
    case "questionnaire":
    case "approval":
      return items.findLastIndex(isPromptItem)
    case "none":
    case "follow-up":
      return -1
    default:
      return assertNever(pending)
  }
}

export function reduceThread(entries: readonly ThreadEntry[], context: ThreadContext): Thread {
  const acc = entries.reduce<Accumulator>((current, entry) => applyEntry(current, entry, context), {
    items: [],
    status: null,
    prompt: null,
    runId: null,
    toolStartedAt: {},
    tasks: [],
    agents: [],
  })
  const pending = pendingOf(acc)
  const closed = closedStateOf(acc.status)
  // L'échec est celui du run : seule la tâche en cours le porte, un sous-agent coupé s'estompe
  const closedAgent = closed === "error" ? "stopped" : closed

  return {
    // Le message sur Telegram se place sous l'élément en attente de réponse.
    items:
      acc.status === "waiting" && pending.kind !== "none"
        ? [...acc.items, { kind: "telegram" }]
        : acc.items,
    status: acc.status,
    pending,
    // Lues sur l'état courant : une relance rend à la liste ce que l'échec avait marqué
    tasks: tasksAsOf(acc.tasks, acc.status),
    agents: acc.agents.map((agent) => closeRunning(agent, closedAgent)),
  }
}
