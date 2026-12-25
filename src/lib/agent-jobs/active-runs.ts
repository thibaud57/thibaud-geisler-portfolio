import type { RunStatus } from "@/generated/agent-os"
import type { CrmJob, DevRunType, DevSpecSessionType } from "@/generated/prisma/client"
import { isActiveRunStatus, isFailedRunStatus } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import type { MissionDailyJob } from "@/lib/agent-jobs/jobs"
import { auditTargetKeyOf, type DevAuditKind } from "@/lib/dev/audits"
import type { PullRequestSummary } from "@/lib/dev/pull-requests"
import type { RunProgress } from "@/lib/dev/run-progress"
import { sessionTargetKeyOf, type SessionTarget } from "@/lib/dev/spec-sessions"
import type { DevAuditId, DevCardId, DevProjectId, DevSpecSessionId } from "@/lib/ids"

export type RunTargetRef =
  | { kind: "company"; id: string }
  | { kind: "person"; id: string }
  | { kind: "candidate"; id: string }
  | { kind: "mission"; id: string }
  | { kind: "page" }
  // Un ajout de lead sans fiche ni candidat : chacun est sa propre cible.
  | { kind: "addition"; runId: string }

export interface ActiveJobRun {
  runId: string
  job: CrmJob
  status: RunStatus
  createdAt: Date
  target: RunTargetRef
  targetLabel: string | null
}

interface ActiveDevRunFields {
  kind: "dev"
  runId: string
  status: RunStatus
  createdAt: Date
  /** `null` pour un run sans liste de tâches. */
  progress: RunProgress | null
}

export interface ActiveCardRun extends ActiveDevRunFields {
  type: DevRunType
  card: {
    id: DevCardId
    number: number
    projectName: string
    repo: string | null
    subproject: string | null
    pullRequest: PullRequestSummary | null
  }
}

export interface ActiveAuditRun extends ActiveDevRunFields {
  type: "AUDIT"
  audit: { id: DevAuditId; kind: DevAuditKind; projectId: DevProjectId; projectName: string }
}

export interface ActiveSessionRun extends ActiveDevRunFields {
  type: "SPEC_SESSION"
  session: { id: DevSpecSessionId; type: DevSpecSessionType; title: string; projectName: string }
}

export type ActiveDevRun = ActiveCardRun | ActiveAuditRun | ActiveSessionRun

/** Une ligne du panneau des runs : le job d'une fiche, le run d'une carte, un audit ou une session de specs. */
export type ActiveRun = ({ kind: "job" } & ActiveJobRun) | ActiveDevRun

function panelRank(status: RunStatus): number {
  switch (status) {
    case "waiting":
      return 0
    case "running":
      return 1
    case "queued":
      return 2
    case "done":
    case "failed":
    case "interrupted":
      return 3
    default:
      return assertNever(status)
  }
}

function keyOf(job: CrmJob, target: RunTargetRef): string {
  switch (target.kind) {
    case "page":
      return `${job}:page`
    case "addition":
      return `${job}:addition:${target.runId}`
    case "company":
    case "person":
    case "candidate":
    case "mission":
      return `${job}:${target.kind}:${target.id}`
    default:
      return assertNever(target)
  }
}

export type Relaunch =
  | { kind: "company"; job: "ENRICH_COMPANY" | "PREFILL_LEGAL_ENTITY"; companyId: string }
  | { kind: "lead"; personId: string }
  | { kind: "page"; job: "DAILY_REVIEW" | "SOURCE_LEADS" }
  | { kind: "mission"; job: MissionDailyJob; opportunityId: string }

// Relancer rejoue le lancement de la fiche : la revue de la semaine (vendredi visé), le CRA (semaine visée)
// et l'ajout de lead (saisie) n'ont pas leur demande en base.
export function relaunchOf({ job, target }: Pick<ActiveJobRun, "job" | "target">): Relaunch | null {
  switch (job) {
    case "ENRICH_COMPANY":
    case "PREFILL_LEGAL_ENTITY":
      return target.kind === "company" ? { kind: "company", job, companyId: target.id } : null
    case "QUALIFY_LEAD":
      return target.kind === "person" ? { kind: "lead", personId: target.id } : null
    case "DAILY_REVIEW":
    case "SOURCE_LEADS":
      return target.kind === "page" ? { kind: "page", job } : null
    case "MISSION_DAILY_REVIEW":
    case "MISSION_DAILY_WRAP":
      return target.kind === "mission" ? { kind: "mission", job, opportunityId: target.id } : null
    case "WEEKLY_REVIEW":
    case "ADD_LEAD":
    case "MISSION_CRA":
      return null
    default:
      return assertNever(job)
  }
}

const mostRecentFirst = (a: { createdAt: Date }, b: { createdAt: Date }): number =>
  b.createdAt.getTime() - a.createdAt.getTime()

function latestPerKey<T extends { createdAt: Date }>(
  rows: readonly T[],
  keyOfRow: (row: T) => string,
): T[] {
  const latest = new Map<string, T>()
  for (const entry of [...rows].sort(mostRecentFirst)) {
    const key = keyOfRow(entry)
    if (!latest.has(key)) latest.set(key, entry)
  }
  return [...latest.values()]
}

// Un run plus récent du même job sur la même fiche remplace le précédent : un échec relancé disparaît, et le
// verrou de lancement garantit qu'un run actif est toujours le dernier de sa fiche.
export function latestPerJobTarget<
  T extends { job: CrmJob; target: RunTargetRef; createdAt: Date },
>(rows: readonly T[]): T[] {
  return latestPerKey(rows, ({ job, target }) => keyOf(job, target))
}

// Un échec ne reste que si son run est le dernier de sa cible. Un run actif reste toujours : lancé hors de l'admin,
// il peut en doubler un autre.
function latestOrActive<T extends { status: RunStatus; createdAt: Date }>(
  rows: readonly T[],
  keyOfRow: (row: T) => string,
): T[] {
  const latest = new Set(latestPerKey(rows, keyOfRow))
  return rows.filter(
    (row) => row.status !== "done" && (isActiveRunStatus(row.status) || latest.has(row)),
  )
}

// La cible d'un audit : son projet et son type.
export function panelAuditRuns(runs: readonly ActiveAuditRun[]): ActiveAuditRun[] {
  return latestOrActive(runs, ({ audit }) => auditTargetKeyOf(audit.projectId, audit.kind))
}

export interface PanelSession extends SessionTarget {
  readonly status: RunStatus
  readonly createdAt: Date
  readonly abandonedAt: Date | null
}

// Une session soldée ne repart plus, mais remplace encore les échecs qui la précèdent.
export function panelSessions<T extends PanelSession>(sessions: readonly T[]): T[] {
  return latestOrActive(sessions, sessionTargetKeyOf).filter(
    ({ abandonedAt }) => abandonedAt === null,
  )
}

// Carte et session se reprennent, un audit se relance : un run de dev a toujours son action
const isRelaunchable = (run: ActiveRun): boolean => run.kind === "dev" || relaunchOf(run) !== null

export function panelRuns(runs: readonly ActiveRun[]): {
  active: ActiveRun[]
  failed: ActiveRun[]
} {
  const active = runs
    .filter((entry) => isActiveRunStatus(entry.status))
    .sort((a, b) => panelRank(a.status) - panelRank(b.status) || mostRecentFirst(a, b))
  // Un échec sans relance possible resterait toute la rétention sans action : son glyphe le montre sur la fiche.
  const failed = runs
    .filter((entry) => isFailedRunStatus(entry.status) && isRelaunchable(entry))
    .sort(mostRecentFirst)
  return { active, failed }
}

export function activeRunCount(runs: readonly ActiveRun[]): number {
  return runs.filter((entry) => isActiveRunStatus(entry.status)).length
}

/** Ce que les écrans montrent des runs : qu'elle change, et ils se relisent. */
export const signatureOf = (runs: readonly ActiveRun[]): string =>
  runs
    .map((run) => {
      const progress = run.kind === "dev" ? run.progress : null
      // Seul le run d'une carte porte une pull request.
      const pullRequest = "card" in run ? run.card.pullRequest : null
      return [
        run.runId,
        run.status,
        progress ? `${progress.done}+${progress.running}/${progress.total}` : "",
        pullRequest ? `${pullRequest.number}-${pullRequest.state}` : "",
      ].join(":")
    })
    .sort()
    .join("|")

export function glyphStatus(status: RunStatus | null): RunStatus | null {
  return status !== null && (isActiveRunStatus(status) || isFailedRunStatus(status)) ? status : null
}
