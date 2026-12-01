import type { RunOut } from "@/generated/agent-os"
import type {
  CandidateFamily,
  CandidateRelevance,
  CandidateStatus,
  Zone,
} from "@/generated/prisma/client"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { joinParts, type LastRun } from "@/lib/agent-jobs/jobs"
import { CANDIDATE_RELEVANCE_RANK } from "@/lib/crm/sourcing-candidates"
import type { SignalFreshness } from "@/lib/crm/signals"
import type { AddLeadInput } from "@/lib/schemas/agent-job"

export interface SourcingViewCandidate {
  readonly id: string
  readonly status: Exclude<CandidateStatus, "ECARTE">
  readonly companyName: string
  readonly title: string
  readonly family: CandidateFamily
  readonly relevance: CandidateRelevance
  readonly freshness: SignalFreshness | null
  readonly zone: Zone | null
  readonly contactName: string | null
  readonly contactJobTitle: string | null
  readonly matchReason: string
  readonly sourceUrl: string
  readonly createdAt: Date
}

// `unknown` : le run n'a pas pu être relu (agent-os injoignable ou run purgé), à distinguer d'un candidat sans run.
// `target` : la cible du fil, lue dans la requête du run (`null` quand le run n'a pas été relu ou n'est pas un ajout).
export type CandidateRunState =
  | { readonly kind: "run"; readonly run: LastRun; readonly target: string | null }
  | { readonly kind: "unknown" }

export interface SourcingRow {
  // L'identifiant du candidat : `useRowDetail` identifie une ligne par son `id`.
  readonly id: string
  readonly candidate: SourcingViewCandidate
  readonly run: LastRun | null
  // La cible du fil du run (« contact · société »), la société du candidat sans nom dans la requête.
  readonly runTarget: string
  readonly selectable: boolean
}

const runTargetOf = (candidate: SourcingViewCandidate, state: CandidateRunState | undefined) =>
  state?.kind === "run" ? (state.target ?? candidate.companyName) : candidate.companyName

// Un candidat gardé reste en vue tant que son ajout n'est pas terminé : en cours (sans case) ou à reprendre (avec case).
const rowOf = (
  candidate: SourcingViewCandidate,
  state: CandidateRunState | undefined,
): SourcingRow | null => {
  if (candidate.status === "A_TRIER") {
    return {
      id: candidate.id,
      candidate,
      run: state?.kind === "run" ? state.run : null,
      runTarget: runTargetOf(candidate, state),
      selectable: true,
    }
  }
  if (state === undefined) return null
  if (state.kind === "unknown") {
    return {
      id: candidate.id,
      candidate,
      run: null,
      runTarget: candidate.companyName,
      selectable: false,
    }
  }
  if (state.run.status === "done") return null
  return {
    id: candidate.id,
    candidate,
    run: state.run,
    runTarget: runTargetOf(candidate, state),
    selectable: !isActiveRunStatus(state.run.status),
  }
}

export function sourcingRows(
  candidates: readonly SourcingViewCandidate[],
  runs: Readonly<Record<string, CandidateRunState>>,
): readonly SourcingRow[] {
  return candidates
    .map((candidate) => rowOf(candidate, runs[candidate.id]))
    .filter((row) => row !== null)
    .toSorted(
      (a, b) =>
        CANDIDATE_RELEVANCE_RANK[a.candidate.relevance] -
          CANDIDATE_RELEVANCE_RANK[b.candidate.relevance] ||
        b.candidate.createdAt.getTime() - a.candidate.createdAt.getTime(),
    )
}

/** Les arguments qui relancent un ajout de lead depuis son run ; `null` pour tout autre run. */
export function relaunchArgs(request: RunOut["request"]): AddLeadInput | null {
  return request.type === "add_lead"
    ? { name: request.name ?? null, company: request.company }
    : null
}

/** La cible du fil d'un ajout de lead, « contact · société » : la société seule quand la requête n'a pas de nom ; `null` pour tout autre run. */
export function candidateRunTarget(request: RunOut["request"]): string | null {
  const args = relaunchArgs(request)
  return args === null ? null : joinParts(args.name, args.company)
}
