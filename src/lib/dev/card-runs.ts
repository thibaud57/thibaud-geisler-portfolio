import { Bug, GitPullRequest, ShieldCheck, Wrench, type LucideIcon } from "lucide-react"

import type { RunOut, RunStatus } from "@/generated/agent-os"
import type {
  DevCardStatus,
  DevProjectStatus,
  DevPullRequestState,
  DevRunStatus,
  DevRunType,
} from "@/generated/prisma/client"
import type { ThreadStatusTexts } from "@/lib/agent-jobs/thread"
import { isActiveRunStatus, isFailedRunStatus } from "@/lib/agent-os/run-events"
import { isOpenDevCard } from "@/lib/dev/dev-cards"
import { devSlugOf } from "@/lib/dev/slug"
import { parseSubprojectRef } from "@/lib/dev/subproject-ref"

export const DEV_RUN_TYPE_LABELS: Readonly<Record<DevRunType, string>> = {
  IMPLEMENTATION: "Implémentation",
  CORRECTION: "Correction",
  FINALIZE: "Clôture de feature",
}

export const DEV_RUN_ICONS: Readonly<Record<DevRunType | "AUDIT", LucideIcon>> = {
  IMPLEMENTATION: Wrench,
  FINALIZE: GitPullRequest,
  CORRECTION: Bug,
  AUDIT: ShieldCheck,
}

// Carte ou audit, un run de dev attend le même worker et s'arrête de la même façon.
export const DEV_RUN_QUEUED_TEXT =
  "En file : il démarre dès qu'une place se libère sur le worker dev"
export const DEV_RUN_STOP_REQUESTED_TOAST = "Le run s'arrête à la fin de l'étape en cours."

export const DEV_CARD_STOP_TEXTS = {
  description:
    "Le run s'interrompt tout de suite, à relancer ou à abandonner ensuite depuis la carte.",
  requestedToast: DEV_RUN_STOP_REQUESTED_TOAST,
} as const

/** Lignes d'état d'un run lancé depuis une carte : elles renvoient à la carte, où se relance le run. */
export const DEV_CARD_STATUS_TEXTS: ThreadStatusTexts = {
  queued: DEV_RUN_QUEUED_TEXT,
  failed: (failedText) => `${failedText} · relancez ou abandonnez depuis la carte`,
  interrupted: "Arrêté depuis l'admin · relancez ou abandonnez depuis la carte",
}

// Les deux énumérations ne diffèrent que par la casse : un statut de plus d'un seul côté casse au typage.
export const runStatusOf = (status: DevRunStatus): RunStatus =>
  status.toLowerCase() as Lowercase<DevRunStatus>

export const devRunStatusOf = (status: RunStatus): DevRunStatus =>
  status.toUpperCase() as Uppercase<RunStatus>

interface RunState {
  readonly status: DevRunStatus
  readonly abandoned: boolean
}

/** Le dernier run d'une carte, un abandonné n'en étant plus un. */
type LatestRun = Pick<RunState, "status"> | null

export const isActiveRun = ({ status }: Pick<RunState, "status">): boolean =>
  isActiveRunStatus(runStatusOf(status))

/** Un run qui n'est pas terminé peut encore repartir : il retient le projet et la référence de sa carte. */
export const isEngagingRun = (run: LatestRun): boolean => run !== null && run.status !== "DONE"

export interface CardWithRun {
  readonly status: DevCardStatus
  readonly run: LatestRun
}

/** Les runs des cartes ouvertes : ceux qui attendent une réponse comptent aussi parmi les actifs. */
export function openRunCounts(cards: readonly CardWithRun[]) {
  const runs = cards.flatMap(({ status, run }) =>
    isOpenDevCard(status) && run !== null ? [run] : [],
  )
  return {
    waitingRuns: runs.filter(({ status }) => status === "WAITING").length,
    activeRuns: runs.filter(isActiveRun).length,
  }
}

export type CardLaunch =
  | { readonly kind: "implementation"; readonly featureSlug: string; readonly subproject: string }
  | { readonly kind: "correction"; readonly slug: string; readonly sentryIssue: string }
  | { readonly kind: "finalize"; readonly featureSlug: string }
  // Une session de specs, lancée par son formulaire et non par la carte.
  | { readonly kind: "write_spec" }
  | { readonly kind: "blocked"; readonly reason: "no_repo" | "spec_not_merged" }
  | { readonly kind: "none" }

interface LaunchableCard {
  readonly status: DevCardStatus
  readonly subproject: string | null
  readonly sentryIssue: string | null
  readonly title: string
  readonly repo: string | null
  readonly projectStatus: DevProjectStatus
  /** La session de specs de la carte qui tourne. */
  readonly session: { readonly id: string } | null
  /** La pull request de la session qui a écrit sa spec n'est pas mergée. */
  readonly specPending: boolean
  readonly pullRequest: { readonly state: DevPullRequestState } | null
}

export type CardBlockReason = Extract<CardLaunch, { kind: "blocked" }>["reason"]

/** Ce qui travaille sur une carte : un run et une session ne tournent jamais ensemble sur la même. */
export type CardWorker = "run" | "session"

const NOTHING_TO_LAUNCH: CardLaunch = { kind: "none" }

/** `featureCards` : les cartes de la même feature dans le même projet. */
export function cardLaunchOf(
  card: LaunchableCard,
  featureCards: readonly { readonly status: DevCardStatus }[],
): CardLaunch {
  if (card.repo === null) return { kind: "blocked", reason: "no_repo" }
  if (card.status === "FAIT" || card.session !== null) return NOTHING_TO_LAUNCH
  // Un run part de `develop`, où une spec n'arrive qu'au merge, qui sort sa carte de « Backlog ». Plus loin, elle y est
  // déjà, même réécrite depuis par une autre session.
  if (card.specPending && card.status === "BACKLOG")
    return { kind: "blocked", reason: "spec_not_merged" }

  const inReview = card.status === "EN_REVUE"

  if (card.subproject !== null) {
    const { featureSlug, number } = parseSubprojectRef(card.subproject)
    if (!inReview) return { kind: "implementation", featureSlug, subproject: number }

    const featureDone = featureCards.every(
      ({ status }) => status === "EN_REVUE" || status === "FAIT",
    )
    // Celle que la clôture ouvre : agent-os en refuse une seconde sur la branche de la feature.
    const isClosing = card.pullRequest?.state === "OPEN"
    return featureDone && !isClosing ? { kind: "finalize", featureSlug } : NOTHING_TO_LAUNCH
  }

  if (inReview) return NOTHING_TO_LAUNCH
  if (card.sentryIssue === null) {
    // Une session de specs ne se lance pas sur un projet archivé.
    return card.projectStatus === "ARCHIVE" ? NOTHING_TO_LAUNCH : { kind: "write_spec" }
  }

  return {
    kind: "correction",
    // Un titre sans lettre latine ni chiffre ne nomme pas de branche.
    slug: devSlugOf(card.title) || devSlugOf(card.sentryIssue),
    sentryIssue: card.sentryIssue,
  }
}

export type CardRunAction = "launch" | "write_spec" | "stop" | "retry" | "abandon"

const LAUNCH_ACTIONS: Readonly<Record<CardLaunch["kind"], readonly CardRunAction[]>> = {
  implementation: ["launch"],
  correction: ["launch"],
  finalize: ["launch"],
  write_spec: ["write_spec"],
  blocked: [],
  none: [],
}

export type RunAction = Extract<CardRunAction, "stop" | "retry" | "abandon">

/** Ce qu'un run appelle : l'arrêter, le solder (abandon ou relance), ou rien. */
export function runActionsOf(run: LatestRun): readonly RunAction[] {
  if (run === null) return []
  if (isActiveRun(run)) return ["stop"]
  return isFailedRunStatus(runStatusOf(run.status)) ? ["abandon", "retry"] : []
}

/** Un run à arrêter ou à solder passe avant ce que la carte pourrait lancer. */
export function cardRunActions(run: LatestRun, launch: CardLaunch): readonly CardRunAction[] {
  const actions = runActionsOf(run)
  return actions.length > 0 ? actions : LAUNCH_ACTIONS[launch.kind]
}

interface RunChange {
  readonly type: DevRunType
  readonly before: RunState | null
  readonly after: RunState
}

/** Où le dernier run d'une carte la mène. Seul un changement d'état l'avance : un déplacement à la main l'emporte. */
export function cardStatusAfter(
  { type, before, after }: RunChange,
  card: DevCardStatus,
): DevCardStatus {
  const changed = before?.status !== after.status || before.abandoned !== after.abandoned
  if (!changed || type === "FINALIZE") return card
  // Un abandon ne rend que la carte qu'un run déjà connu tenait « En cours ».
  if (after.abandoned) return before?.abandoned === false && card === "EN_COURS" ? "PRET" : card
  if (after.status === "DONE") {
    // Un run découvert terminé n'a jamais tenu la carte : seule « Fait » le refuse.
    const moves = before === null ? card !== "FAIT" : card === "EN_COURS"
    return moves ? "EN_REVUE" : card
  }

  // Lancé ou relancé seulement : d'un état actif à un autre, la carte reste où elle est.
  const started = isActiveRun(after) && (before === null || !isActiveRun(before))
  return started ? "EN_COURS" : card
}

/** Le type et la branche de travail d'un run chez agent-os, `null` pour un run qui n'est pas celui d'une carte. */
export function cardRunTargetOf(
  request: RunOut["request"],
): { type: DevRunType; branch: string } | null {
  if (request.type === "implementation") {
    return { type: "IMPLEMENTATION", branch: `feat/${request.feature_slug}` }
  }
  if (request.type === "finalize") {
    return { type: "FINALIZE", branch: `feat/${request.feature_slug}` }
  }
  return request.type === "correction"
    ? { type: "CORRECTION", branch: `fix/${request.slug}` }
    : null
}
