import type { DevRunStatus } from "@/generated/prisma/client"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { formatShortInstantDate } from "@/lib/date-time"
import { openFindingsText } from "@/lib/dev/audits"
import { openRunCounts, runStatusOf, type CardWithRun } from "@/lib/dev/card-runs"
import { openCardCount } from "@/lib/dev/dev-cards"
import {
  currentFeature,
  featureHint,
  PHASE_LABELS,
  phaseCountLabel,
  phaseProgress,
  type PhaseProgress,
  type TrackedFeature,
} from "@/lib/dev/features"
import { countOf } from "@/lib/text"

// Les lignes des faits de la page d'un projet, `null` sans rien à montrer.

export function phaseFactLines(phases: readonly PhaseProgress[]): StackedLines | null {
  const [first, second] = phases.map(
    ({ phase, ...count }) => `${PHASE_LABELS[phase]} · ${phaseCountLabel(count)}`,
  )
  return first === undefined ? null : { primary: first, secondary: second ?? null }
}

export function currentFeatureLines(features: readonly TrackedFeature[]): StackedLines | null {
  const current = currentFeature(features)
  return current && { primary: current.title, secondary: featureHint(current.progress) }
}

/** Ce que le dépôt d'un projet donne à sa ligne de la liste. */
export type RepoProgress =
  | {
      readonly kind: "read"
      readonly phases: readonly PhaseProgress[]
      readonly current: StackedLines | null
    }
  | { readonly kind: "unavailable" }

/** `null` : la lecture du dépôt a échoué. */
export const repoProgressOf = (features: readonly TrackedFeature[] | null): RepoProgress =>
  features === null
    ? { kind: "unavailable" }
    : { kind: "read", phases: phaseProgress(features), current: currentFeatureLines(features) }

function runsText(waiting: number, active: number): string | null {
  if (waiting > 0) {
    return waiting > 1 ? `${waiting} runs attendent une réponse` : "1 run attend une réponse"
  }
  if (active > 0) return active > 1 ? `${active} runs actifs` : "1 run actif"
  return null
}

export function kanbanLines(cards: readonly CardWithRun[]): StackedLines | null {
  if (cards.length === 0) return null

  const open = openCardCount(cards)
  const { waitingRuns, activeRuns } = openRunCounts(cards)
  return {
    primary: `${countOf(open, "carte")} ${open > 1 ? "ouvertes" : "ouverte"}`,
    secondary: runsText(waitingRuns, activeRuns),
  }
}

export function lastAuditLines(
  lastAudit: { readonly at: Date; readonly status: DevRunStatus } | null,
  openFindings: number,
): StackedLines | null {
  if (lastAudit === null) return null

  const { at, status } = lastAudit
  const unfinished = status === "DONE" ? null : RUN_STATUS_LABELS[runStatusOf(status)]
  return {
    primary: formatShortInstantDate(at),
    secondary: joinParts(unfinished, openFindingsText(openFindings)),
  }
}
