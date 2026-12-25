import type { EntityAction, RunStatus } from "@/generated/agent-os"
import type { AttachmentRef, RunEvent, RunQuestion } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import { closedStateOf, tasksAsOf, toRunTask, type RunTask } from "@/lib/dev/run-progress"

import { failedRunText } from "./run-display"
import {
  closeSteps,
  withAgentEvent,
  withEntityEvent,
  withToolEvent,
  type Step,
} from "./thread-steps"

export type { AgentStep, Step, StepState, ToolStep } from "./thread-steps"

export interface ThreadEntry {
  readonly runId: string
  readonly event: RunEvent
}

export type ProposalOutcome = "Acceptée" | "Refusée" | "Remplacée"
export type ApprovalOutcome = "Autorisé" | "Refusé"

/** Pièce d'un tour du propriétaire : sans identifiant, elle ne s'ouvre pas. */
export interface OwnerAttachment {
  readonly name: string
  readonly id?: string
}

// Une même demande peut revenir : son rang parmi les identiques, absent pour la première
interface Repeatable {
  rank?: number
}

export type ThreadItem =
  | { kind: "owner"; runId: string; text: string; attachments: OwnerAttachment[] }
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
  | ({
      kind: "questionnaire"
      questions: readonly RunQuestion[]
      /** Choix donnés par texte de question, `null` sans aucun : une réponse tapée est une bulle `owner`. */
      answers: Readonly<Record<string, string>> | null
    } & Repeatable)
  | ({
      kind: "approval"
      approvalId: string
      toolName: string
      arguments: string
      reason: string | null
      outcome: ApprovalOutcome | null
    } & Repeatable)
  | { kind: "image"; runId: string; attachmentId: string; caption: string }
  | { kind: "status"; status: "queued" | "failed" | "interrupted"; text: string }
  | { kind: "telegram" }
  | { kind: "follow-up" }

const MARKER_KINDS = ["status", "telegram", "follow-up"] as const

/** Ligne du fil qui ne vient pas de l'agent : un statut ou un séparateur. */
export type MarkerItem = Extract<ThreadItem, { kind: (typeof MARKER_KINDS)[number] }>
/** Ce que le propriétaire a écrit : une suite, une relance ou une réponse tapée. */
export type OwnerItem = Extract<ThreadItem, { kind: "owner" }>
/** Pièce de la réponse de l'agent, regroupée entre deux marqueurs ou tours du propriétaire. */
export type MessageItem = Exclude<ThreadItem, MarkerItem | OwnerItem>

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
  /** Liste de tâches que tient la session. */
  tasks: readonly RunTask[]
}

export interface ThreadStatusTexts {
  queued: string
  failed: (failedText: string) => string
  interrupted: string
}

export interface ThreadContext {
  quotaResetsAt: Date | null
  /** Lignes d'état propres à la surface, celles d'un job par défaut. */
  statusTexts?: ThreadStatusTexts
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
  // Départ de chaque appel et de chaque sous-agent : leur durée s'en déduit. Mutée en place, elle ne sort pas de
  // `reduceThread` : recopiée à chaque appel, elle coûtait l'essentiel d'une réduction à 2 000 étapes
  readonly startedAt: Map<string, number>
  readonly tasks: readonly RunTask[]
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

const statusItem = (
  event: Extract<RunEvent, { type: "status" }>,
  { quotaResetsAt, statusTexts = JOB_STATUS_TEXTS }: ThreadContext,
): ThreadItem | null => {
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

const applyTimed = (
  acc: Accumulator,
  id: string,
  { phase, at }: Pick<Extract<RunEvent, { type: "tool" }>, "phase" | "at">,
  place: (items: readonly ThreadItem[], durationMs: number | null) => readonly ThreadItem[],
): Accumulator => {
  const time = Date.parse(at)

  switch (phase) {
    case "started":
      acc.startedAt.set(id, time)
      return { ...acc, items: place(acc.items, null) }
    case "finished": {
      const startedAt = acc.startedAt.get(id)

      return { ...acc, items: place(acc.items, startedAt === undefined ? null : time - startedAt) }
    }
    default:
      return assertNever(phase)
  }
}

// Les `text` d'agent-os sont des morceaux d'un même flux : ils se concatènent tels quels.
const applyText = (
  acc: Accumulator,
  { text, startsMessage }: Extract<RunEvent, { type: "text" }>,
): Accumulator => {
  const last = acc.items.at(-1)

  return {
    ...acc,
    items:
      !startsMessage && last?.kind === "text"
        ? [...acc.items.slice(0, -1), { kind: "text", markdown: `${last.markdown}${text}` }]
        : [...acc.items, { kind: "text", markdown: text }],
  }
}

const ownerItem = (
  runId: string,
  text: string,
  attachments: readonly AttachmentRef[],
): OwnerItem => ({
  kind: "owner",
  runId,
  text,
  attachments: attachments.map(({ id, name }) => ({ id, name })),
})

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

// La clé d'une réponse est le texte de sa question
const isAnsweredBy = (item: ThreadItem, answers: Readonly<Record<string, AnswerOut>>): boolean => {
  if (item.kind === "proposal")
    return item.outcome === null && Object.hasOwn(answers, item.question)
  return (
    item.kind === "questionnaire" &&
    item.questions.some(({ question }) => Object.hasOwn(answers, question))
  )
}

/** Les choix donnés par texte de question, `null` sans aucun : un texte libre n'en est pas un. */
export const choicesOf = (
  questions: readonly RunQuestion[],
  answers: Readonly<Record<string, AnswerOut>>,
): Readonly<Record<string, string>> | null => {
  const chosen = questions.flatMap(({ question }) => {
    const answer = answers[question]
    return answer?.kind === "choice" ? [[question, answer.labels.join(", ")] as const] : []
  })
  return chosen.length === 0 ? null : Object.fromEntries(chosen)
}

const withAnswer = (item: ThreadItem, answers: Readonly<Record<string, AnswerOut>>): ThreadItem => {
  if (item.kind === "questionnaire") {
    return { ...item, answers: choicesOf(item.questions, answers) }
  }
  if (item.kind !== "proposal") return item

  const answer = answers[item.question]
  return answer === undefined ? item : { ...item, outcome: proposalOutcomeOf(answer) }
}

// Une réponse tranche la question en attente : un run n'en attend qu'une à la fois.
const applyAnswer = (
  acc: Accumulator,
  runId: string,
  { answers, attachments }: Extract<RunEvent, { type: "answer" }>,
): Accumulator => {
  const index = acc.items.findLastIndex((item) => isAnsweredBy(item, answers))
  const decided = acc.items.map((item, i) => (i === index ? withAnswer(item, answers) : item))
  // Les pièces accompagnent la réponse entière : elles vont sous son premier texte
  const typed = Object.values(answers)
    .flatMap((given) => (given.kind === "text" ? [given.text] : []))
    .map((text, rank) => ownerItem(runId, text, rank === 0 ? attachments : []))

  return { ...acc, items: [...decided, ...typed], prompt: null }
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
      : { kind: "questionnaire", questions, answers: null }
  const prompt: PendingInput =
    single === undefined
      ? { kind: "questionnaire" }
      : { kind: "question", question: single.question }

  return { ...acc, items: appendPrompt(acc.items, item), prompt }
}

// L'échec est celui du run : seule la tâche en cours le porte, une étape coupée s'estompe
const closedStepStateOf = (status: RunStatus | null): "done" | "stopped" | null => {
  const closed = closedStateOf(status)
  return closed === "error" ? "stopped" : closed
}

const applyStatus = (
  acc: Accumulator,
  event: Extract<RunEvent, { type: "status" }>,
  context: ThreadContext,
): Accumulator => {
  // Le statut suivant remplace la ligne de statut précédente, même suivie du message d'une relance
  const tail = acc.items.findLastIndex((item) => item.kind !== "owner")
  const base =
    acc.items[tail]?.kind === "status" ? acc.items.filter((_, i) => i !== tail) : acc.items
  // Une relance repart dans un nouveau processus : les étapes de la tentative close n'auront jamais de fin.
  // Le `queued` qui suit une réponse ne ferme rien : la session reprend.
  const restarted = closedStateOf(acc.status) !== null && closedStateOf(event.status) === null
  const closing = closedStepStateOf(event.status) ?? (restarted ? "stopped" : null)
  const steps = closing === null ? base : closeSteps(base, closing)
  const line = statusItem(event, context)

  return {
    ...acc,
    items: line === null ? steps : [...steps, line],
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
      return applyText(acc, event)
    case "question":
      return applyQuestion(acc, event.questions)
    case "answer":
      return applyAnswer(withoutImages(acc), runId, event)
    case "message":
      return { ...acc, items: [...acc.items, ownerItem(runId, event.text, event.attachments)] }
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
      return applyTimed(acc, event.callId, event, (items, durationMs) =>
        withToolEvent(items, event, durationMs),
      )
    case "entity":
      return { ...acc, items: withEntityEvent(acc.items, event) }
    case "todo":
      // Vide, elle efface : agent-os n'en écrit une qu'à la relance sur une session neuve
      return { ...acc, tasks: event.tasks.map(toRunTask) }
    case "agent":
      return applyTimed(acc, event.agentId, event, (items, durationMs) =>
        withAgentEvent(items, event, durationMs),
      )
    case "image":
      return {
        ...acc,
        items: [
          ...acc.items,
          { kind: "image", runId, attachmentId: event.attachmentId, caption: event.caption },
        ],
      }
    case "end":
      return acc
    default:
      return assertNever(event)
  }
}

const applyEntry = (acc: Accumulator, entry: ThreadEntry, context: ThreadContext): Accumulator => {
  const nextRun = acc.runId !== null && acc.runId !== entry.runId
  // La liste vient de la session, ses heures du run : celle du run d'avant s'efface jusqu'au `todo` du nouveau
  const carried = nextRun ? { ...acc, tasks: [] } : acc
  // Le message qui ouvre une suite la dit déjà : seul un run sans lui garde le séparateur
  const resumed =
    nextRun && entry.event.type !== "message"
      ? { ...carried, items: [...carried.items, { kind: "follow-up" } satisfies ThreadItem] }
      : carried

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
    startedAt: new Map(),
    tasks: [],
  })
  const pending = pendingOf(acc)
  // Une étape partie après le statut final n'aura pas de fin : elle se ferme à la lecture
  const closing = closedStepStateOf(acc.status)
  const items = closing === null ? acc.items : closeSteps(acc.items, closing)

  return {
    // Le message sur Telegram se place sous l'élément en attente de réponse.
    items:
      acc.status === "waiting" && pending.kind !== "none"
        ? [...items, { kind: "telegram" }]
        : items,
    status: acc.status,
    pending,
    // Lues sur l'état courant : une relance rend à la liste ce que l'échec avait marqué
    tasks: tasksAsOf(acc.tasks, acc.status),
  }
}
