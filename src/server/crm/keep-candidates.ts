import "server-only"

import { createHash } from "node:crypto"

import type { SourcingCandidate } from "@/generated/prisma/client"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { relaunchArgs } from "@/lib/agent-jobs/sourcing-view"
import { assertNever } from "@/lib/assert-never"
import type { SourcingCandidateId } from "@/lib/ids"
import { addLeadSchema, type AddLeadInput } from "@/lib/schemas/agent-job"
import type { AgentOsRun } from "@/server/agent-os/client"
import type { AgentOsError } from "@/server/agent-os/errors"
import { getRunIfKept } from "@/server/agent-os/read-run"
import { findSourcingCandidateById } from "@/server/queries/sourcing-candidates"
import { fail, ok, type DomainResult } from "@/server/result"

import { launchJob, type LaunchError } from "./agent-jobs"
import { latestRunOfTarget } from "./job-runs"
import { triageSourcingCandidate, type CandidateTriageError } from "./sourcing-candidates"

export type KeepRefusal =
  | { code: "candidate_gone" }
  | { code: "already_dropped" }
  | { code: "already_kept" }
  | { code: "addition_running" }
  // agent-os refuse un texte qu'il ne lit pas (`require_job_text`) : le refus vient d'ici, sans appel au service.
  | { code: "unreadable" }
  | { code: "read_failed"; error: AgentOsError }
  | { code: "launch_failed"; error: LaunchError }
  // Le quota vaut pour tous les ajouts suivants : le lot s'arrête de lancer.
  | { code: "quota_exhausted"; error: AgentOsError }

export type KeepOutcome =
  /** `triage` : l'échec du tri qui suit un lancement réussi, que ce lancement n'annule pas. */
  | { kind: "launched"; id: SourcingCandidateId; triage: CandidateTriageError | null }
  /** `companyName` vaut `null` pour un candidat disparu : il n'a plus d'entreprise à nommer. */
  | {
      kind: "refused"
      id: SourcingCandidateId
      companyName: string | null
      refusal: KeepRefusal
    }

type Addition = DomainResult<AddLeadInput, KeepRefusal>

const unreadable = fail({ code: "unreadable" } as const)

const parsedAddition = (raw: AddLeadInput): Addition => {
  const parsed = addLeadSchema.safeParse(raw)
  return parsed.success ? ok(parsed.data) : unreadable
}

// Le dernier run d'ajout du candidat ; `null` sans run, ou purgé par agent-os.
async function lastAdditionOf(
  candidateId: SourcingCandidateId,
): Promise<DomainResult<AgentOsRun | null, KeepRefusal>> {
  const previous = await latestRunOfTarget({ kind: "candidate", candidateId })
  if (previous === null) return ok(null)

  const state = await getRunIfKept(previous.runId)
  return state.ok ? ok(state.value) : fail({ code: "read_failed", error: state.error })
}

// Un ajout échoué ou interrompu repart de la requête de son run ; un ajout actif ou terminé n'a rien à relancer.
// Sans run lisible (aucun, ou purgé) ou sans requête d'ajout, `fallback` décide : un candidat à trier repart de
// sa société et de son contact, un gardé n'a rien à relancer.
async function additionFromLastRun(
  candidateId: SourcingCandidateId,
  fallback: () => Addition,
): Promise<Addition> {
  const last = await lastAdditionOf(candidateId)
  if (!last.ok) return last
  if (last.value === null) return fallback()

  const { status, request } = last.value
  if (isActiveRunStatus(status)) return fail({ code: "addition_running" })
  if (status !== "failed" && status !== "interrupted") return fail({ code: "already_kept" })

  const args = relaunchArgs(request)
  return args === null ? fallback() : parsedAddition(args)
}

// Un candidat à trier peut déjà avoir un ajout (lancement réussi, tri en échec) : il suit la règle d'un gardé sur
// son dernier run.
function additionOf(id: SourcingCandidateId, candidate: SourcingCandidate): Promise<Addition> {
  switch (candidate.status) {
    case "A_TRIER":
      return additionFromLastRun(id, () =>
        parsedAddition({ company: candidate.companyName, name: candidate.contactName }),
      )
    case "GARDE":
      return additionFromLastRun(id, () => fail({ code: "already_kept" }))
    case "ECARTE":
      return Promise.resolve(fail({ code: "already_dropped" }))
    default:
      return assertNever(candidate.status)
  }
}

// Même clé pour le même candidat d'un même clic (un double clic rejoue les runs), une autre par candidat.
const candidateKeyOf = (clickKey: string, candidateId: string): string =>
  createHash("sha256").update(`${clickKey}:${candidateId}`).digest("hex")

type KeepInput =
  | { kind: "gone"; id: SourcingCandidateId }
  | {
      kind: "found"
      id: SourcingCandidateId
      candidate: SourcingCandidate
      addition: Addition
    }

// Les lectures d'un candidat (sa fiche, les arguments de son ajout) ne dépendent d'aucun lancement.
async function prepareKeep(id: SourcingCandidateId, now: Date): Promise<KeepInput> {
  const candidate = await findSourcingCandidateById(id, now)
  if (candidate === null) return { kind: "gone", id }
  return { kind: "found", id, candidate, addition: await additionOf(id, candidate) }
}

async function keepOne(
  input: KeepInput,
  clickKey: string,
  exhausted: AgentOsError | null,
  now: Date,
): Promise<KeepOutcome> {
  if (input.kind === "gone") {
    return {
      kind: "refused",
      id: input.id,
      companyName: null,
      refusal: { code: "candidate_gone" },
    }
  }
  const { id, candidate, addition } = input
  const refused = (refusal: KeepRefusal): KeepOutcome => ({
    kind: "refused",
    id,
    companyName: candidate.companyName,
    refusal,
  })
  if (exhausted !== null) return refused({ code: "quota_exhausted", error: exhausted })
  if (!addition.ok) return refused(addition.error)

  // Avant le tri : il efface le contact que l'ajout emporte.
  const launched = await launchJob(
    { job: "ADD_LEAD", ...addition.value, candidateId: id },
    candidateKeyOf(clickKey, id),
  )
  if (!launched.ok) return refused({ code: "launch_failed", error: launched.error })

  // Le run est lancé : un tri en échec ne l'annule pas, le candidat reste à trier avec son ajout suivi.
  const triaged =
    candidate.status === "A_TRIER" ? await triageSourcingCandidate(id, "GARDE", now) : ok(null)
  return { kind: "launched", id, triage: triaged.ok ? null : triaged.error }
}

const quotaOf = (outcome: KeepOutcome): AgentOsError | null =>
  outcome.kind === "refused" &&
  outcome.refusal.code === "launch_failed" &&
  outcome.refusal.error.code === "agent_os" &&
  outcome.refusal.error.error.code === "quota"
    ? outcome.refusal.error.error
    : null

/** Garde les candidats dans l'ordre reçu : un ajout lancé par candidat, puis son tri ; le quota arrête les suivants. */
export async function keepSourcingCandidates(
  ids: readonly SourcingCandidateId[],
  clickKey: string,
  now: Date,
): Promise<readonly KeepOutcome[]> {
  const inputs = await Promise.all(ids.map((id) => prepareKeep(id, now)))

  // Séquentiel : l'ordre reçu est celui des lancements, et le quota arrête les suivants.
  const outcomes: KeepOutcome[] = []
  let exhausted: AgentOsError | null = null
  for (const input of inputs) {
    const outcome = await keepOne(input, clickKey, exhausted, now)
    exhausted ??= quotaOf(outcome)
    outcomes.push(outcome)
  }
  return outcomes
}
