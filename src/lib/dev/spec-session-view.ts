import type { RunStatus } from "@/generated/agent-os"
import type {
  DevPullRequestState,
  DevRunStatus,
  DevSpecSessionType,
} from "@/generated/prisma/client"
import { joinParts } from "@/lib/agent-jobs/jobs"
import type { RunPromptMode } from "@/lib/agent-jobs/prompt-mode"
import type { PendingInput } from "@/lib/agent-jobs/thread"
import { isActiveRunStatus, isFailedRunStatus } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import { runActionsOf, runStatusOf, type RunAction } from "@/lib/dev/card-runs"
import { DEV_CARD_STATUS_LABELS, devCardRef } from "@/lib/dev/dev-cards"
import {
  isPullRequestClosed,
  pullRequestName,
  type PullRequestSummary,
} from "@/lib/dev/pull-requests"
import { progressOf, type RunTask } from "@/lib/dev/run-progress"
import { SESSION_CLOSED_INPUT_TEXTS, SPEC_SESSION_TYPE_LABELS } from "@/lib/dev/spec-sessions"
import type { DevCardId } from "@/lib/ids"
import { taskProgressLabel } from "@/lib/missions/workstream-view"
import { countOf } from "@/lib/text"
import type { SpecSessionCard } from "@/server/queries/dev-spec-sessions"

/** « <type> · <projet> · <feature> » sous le titre d'une session. */
export const sessionSubtitleOf = ({
  type,
  feature,
  project,
}: {
  readonly type: DevSpecSessionType
  readonly feature: string
  readonly project: { readonly name: string }
}): string =>
  joinParts(
    SPEC_SESSION_TYPE_LABELS[type],
    project.name,
    // Le titre d'un découpage est déjà sa feature
    type === "DECOUPAGE" ? null : feature,
  )

/** Les gestes d'une session sur son run, une abandonnée n'en ayant plus. */
export const sessionActionsOf = ({
  status,
  abandoned,
}: {
  readonly status: DevRunStatus
  readonly abandoned: boolean
}): readonly RunAction[] => runActionsOf(abandoned ? null : { status })

const PROGRESS_STATES: Readonly<Record<RunStatus, string>> = {
  queued: "en file",
  running: "en cours",
  waiting: "une question vous attend",
  done: "terminée",
  failed: "en échec",
  interrupted: "arrêtée",
}

const AWAITED_TASKS_TEXT = "La liste arrive avec la première étape."

export type SessionProgressCard =
  { readonly kind: "hidden" } | { readonly kind: "shown"; readonly description: string | null }

/** La card « Avancement » : son compte, à défaut l'annonce de la liste tant que la session est en file ou au travail. */
export function sessionProgressCardOf(
  tasks: readonly RunTask[],
  status: RunStatus,
  /** La chaîne est lue et rejouée : avant, une liste vide ne dit rien. */
  threadRead: boolean,
): SessionProgressCard {
  if (tasks.length > 0) {
    const count = taskProgressLabel(progressOf(tasks))
    return { kind: "shown", description: joinParts(count, PROGRESS_STATES[status]) }
  }
  if (!threadRead) return { kind: "shown", description: null }
  return isActiveRunStatus(status)
    ? { kind: "shown", description: AWAITED_TASKS_TEXT }
    : { kind: "hidden" }
}

const PULL_REQUEST_STATES: Readonly<Record<DevPullRequestState, string>> = {
  OPEN: "ouverte",
  MERGED: "mergée",
  CLOSED: "fermée",
}

export type SessionResultLine =
  | { readonly kind: "pending"; readonly label: "Pull request" | "Cartes" }
  | { readonly kind: "nothing" }
  | { readonly kind: "pull_request"; readonly label: string; readonly url: string }
  | {
      readonly kind: "card"
      readonly id: DevCardId
      readonly title: string
      /** « C-22 · Backlog ». */
      readonly detail: string
      readonly specHref: string | null
    }
  | { readonly kind: "card_count"; readonly label: string }

interface ResultSession {
  readonly type: DevSpecSessionType
  readonly status: DevRunStatus
  /** Abandonnée ou soldée avant sa fin : plus rien ne viendra. */
  readonly abandoned: boolean
  readonly pullRequest: PullRequestSummary | null
  readonly cards: readonly SpecSessionCard[]
}

const isOver = ({ status, abandoned }: ResultSession): boolean => abandoned || status === "DONE"

function pullRequestLineOf(session: ResultSession): SessionResultLine {
  const { pullRequest } = session
  if (pullRequest !== null) {
    const { url, state } = pullRequest
    const label = `${pullRequestName(pullRequest)} ${PULL_REQUEST_STATES[state]}`
    return { kind: "pull_request", label, url }
  }
  return isOver(session) ? { kind: "nothing" } : { kind: "pending", label: "Pull request" }
}

function cardCountLineOf(cards: ResultSession["cards"]): SessionResultLine {
  const [first] = cards
  const shared = first !== undefined && cards.every(({ status }) => status === first.status)
  const column = shared ? ` en ${DEV_CARD_STATUS_LABELS[first.status]}` : ""
  return { kind: "card_count", label: `${countOf(cards.length, "carte")}${column}` }
}

function cardLinesOf(session: ResultSession): readonly SessionResultLine[] {
  const { type, cards } = session
  if (cards.length > 0) {
    return [
      ...cards.map(({ id, number, title, status: column, specHref }): SessionResultLine => ({
        kind: "card",
        id,
        title,
        detail: joinParts(devCardRef(number), DEV_CARD_STATUS_LABELS[column]),
        specHref,
      })),
      cardCountLineOf(cards),
    ]
  }
  // Un document ne pose jamais de carte
  return isOver(session) || type === "DOCUMENT" ? [] : [{ kind: "pending", label: "Cartes" }]
}

/** Les lignes de « Résultat » : ce qui est écrit reste montré pendant une retouche. */
export const sessionResultLines = (session: ResultSession): readonly SessionResultLine[] => [
  pullRequestLineOf(session),
  ...cardLinesOf(session),
]

export type SessionInput =
  | { readonly kind: "none" }
  | { readonly kind: "closed"; readonly reason: string }
  | { readonly kind: "open"; readonly placeholder: string; readonly hold?: string }

const ANSWER_PLACEHOLDER = "Répondre ou préciser…"
const RETOUCH_PLACEHOLDER = "Demander une retouche…"

const holdTextOf = (pending: PendingInput["kind"]): string => {
  switch (pending) {
    // Plusieurs questions se répondent par leur carte, comme un accord
    case "questionnaire":
      return "Répondez par le questionnaire."
    case "approval":
      return "Autorisez ou refusez l'outil ci-dessus."
    case "none":
    case "question":
    case "follow-up":
      return "La session travaille."
    default:
      return assertNever(pending)
  }
}

interface InputSession {
  readonly abandoned: boolean
  readonly pullRequest: { readonly state: DevPullRequestState } | null
  /** agent-os a refusé un message à ce run arrêté : seul « Relancer » le reprend. */
  readonly relaunchOnly: boolean
  readonly pending: PendingInput["kind"]
}

/** La saisie d'une session : absente, fermée avec sa raison, ou ouverte et parfois retenue. */
export function sessionInputOf(
  mode: RunPromptMode,
  { abandoned, pullRequest, relaunchOnly, pending }: InputSession,
): SessionInput {
  if (abandoned || mode.kind === "none") return { kind: "none" }

  const hold = mode.kind === "hold" ? holdTextOf(pending) : undefined
  // Une retouche encore en route se suit et se répond, sa pull request close ou non
  const takesMessage = mode.kind === "follow-up" || mode.kind === "restart"
  if (takesMessage && isPullRequestClosed(pullRequest)) {
    return { kind: "closed", reason: SESSION_CLOSED_INPUT_TEXTS.pullRequestClosed }
  }
  if (mode.kind === "restart" && relaunchOnly) {
    return { kind: "closed", reason: SESSION_CLOSED_INPUT_TEXTS.relaunchOnly }
  }

  const placeholder = mode.kind === "follow-up" ? RETOUCH_PLACEHOLDER : ANSWER_PLACEHOLDER
  return hold === undefined ? { kind: "open", placeholder } : { kind: "open", placeholder, hold }
}

interface SessionSnapshot {
  readonly runId: string
  readonly status: DevRunStatus
  /** Mise à jour du run chez agent-os. */
  readonly runUpdatedAt: Date
}

/**
 * Vrai quand le fil suivi ne peut plus montrer ce que le serveur sait : un tour qu'il ne suit pas (retouche venue
 * d'ailleurs ou abandonnée), ou son run reparti après la clôture de son flux.
 */
export function isSessionRestarted(
  seen: SessionSnapshot,
  next: SessionSnapshot,
  followed: { readonly runId: string; readonly status: RunStatus | null },
): boolean {
  if (next.runId !== seen.runId) return next.runId !== followed.runId
  if (followed.status === null || !isFailedRunStatus(followed.status)) return false
  if (!isFailedRunStatus(runStatusOf(next.status))) return next.status !== seen.status
  // Arrêté des deux côtés puis mis à jour : reparti et retombé entre deux lectures
  return (
    isFailedRunStatus(runStatusOf(seen.status)) &&
    next.runUpdatedAt.getTime() > seen.runUpdatedAt.getTime()
  )
}
