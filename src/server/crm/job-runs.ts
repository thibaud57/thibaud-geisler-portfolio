import "server-only"

import type { CrmJob, JobRunFinalStatus, Prisma } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import {
  companyIdSchema,
  opportunityIdSchema,
  personIdSchema,
  sourcingCandidateIdSchema,
  type CompanyId,
  type OpportunityId,
  type PersonId,
  type SourcingCandidateId,
} from "@/lib/ids"
import { createdLeadId, finalStatusOf, runRetentionCutoff } from "@/lib/agent-jobs/jobs"
import { prisma } from "@/lib/prisma"
import { rowExists } from "@/lib/server-utils"
import { getRun } from "@/server/agent-os/client"

export type JobRunTarget =
  | { kind: "company"; companyId: CompanyId }
  | { kind: "person"; personId: PersonId }
  | { kind: "candidate"; candidateId: SourcingCandidateId }
  | { kind: "mission"; opportunityId: OpportunityId }
  | { kind: "page" }

export interface JobRunRef {
  readonly runId: string
  readonly job: CrmJob
}

// `id` (uuid v7, ordonné dans le temps) départage deux runs enregistrés dans la même milliseconde.
const MOST_RECENT_FIRST = [{ createdAt: "desc" }, { id: "desc" }] as const

const NO_TARGET = {
  companyId: null,
  personId: null,
  candidateId: null,
  opportunityId: null,
} as const

// Une cible fiche ne filtre que sur sa colonne : un ajout rattaché à son lead porte la personne ET le candidat,
// il reste le dernier run de l'une et de l'autre. Seule la page exige toutes les colonnes vides.
const matchOf = (target: JobRunTarget) => {
  switch (target.kind) {
    case "company":
      return { companyId: target.companyId }
    case "person":
      return { personId: target.personId }
    case "candidate":
      return { candidateId: target.candidateId }
    case "mission":
      return { opportunityId: target.opportunityId }
    case "page":
      return NO_TARGET
    default:
      return assertNever(target)
  }
}

const columnsOf = (target: JobRunTarget) => ({ ...NO_TARGET, ...matchOf(target) })

const targetOf = (row: {
  companyId: string | null
  personId: string | null
  candidateId: string | null
  opportunityId: string | null
}): JobRunTarget =>
  row.companyId !== null
    ? { kind: "company", companyId: companyIdSchema.parse(row.companyId) }
    : row.personId !== null
      ? { kind: "person", personId: personIdSchema.parse(row.personId) }
      : row.candidateId !== null
        ? { kind: "candidate", candidateId: sourcingCandidateIdSchema.parse(row.candidateId) }
        : row.opportunityId !== null
          ? { kind: "mission", opportunityId: opportunityIdSchema.parse(row.opportunityId) }
          : { kind: "page" }

const TARGET_COLUMNS = {
  company: "companyId",
  person: "personId",
  candidate: "candidateId",
} as const

/**
 * Sérialise les lancements d'une même cible jusqu'à la fin de la transaction : « dernier run actif ? »
 * puis « créer le run » ne forment une décision atomique que sous ce verrou (deux onglets, liste et détail).
 * `scope` nomme la cible : une fiche (`company:<id>`, `person:<id>`), une mission (`mission:<id>`) ou un job de
 * page (`page:<job>`).
 * Premier ordre de la transaction : le verrou pris, les lectures suivantes voient le run de l'autre lancement.
 */
export async function lockLaunches(db: Prisma.TransactionClient, scope: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`launch:${scope}`}))`
}

export async function recordJobRun(
  input: {
    runId: string
    job: CrmJob
    target: JobRunTarget
  },
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  // Idempotent : un lancement ou une suite rejoués par agent-os (même clé) rendent le même run.
  await db.crmJobRun.upsert({
    where: { runId: input.runId },
    create: { runId: input.runId, job: input.job, ...columnsOf(input.target) },
    update: {},
  })
}

/** `finalStatus` vaut `null` tant que le run n'a pas été lu terminé : seul ce cas demande une lecture chez agent-os. */
export interface StoredRun {
  readonly runId: string
  readonly finalStatus: JobRunFinalStatus | null
}

export function latestRunOf(
  job: CrmJob,
  target: JobRunTarget,
  db: Prisma.TransactionClient = prisma,
): Promise<StoredRun | null> {
  return db.crmJobRun.findFirst({
    where: { job, ...matchOf(target) },
    orderBy: [...MOST_RECENT_FIRST],
    select: { runId: true, finalStatus: true },
  })
}

export async function latestRunIdOf(
  job: CrmJob,
  target: JobRunTarget,
  db: Prisma.TransactionClient = prisma,
): Promise<string | null> {
  return (await latestRunOf(job, target, db))?.runId ?? null
}

// `finalStatus: null` : le premier état final lu fait foi, un run terminé ne change plus.
export async function recordFinalStatus(
  runId: string,
  finalStatus: JobRunFinalStatus,
): Promise<void> {
  await prisma.crmJobRun.updateMany({ where: { runId, finalStatus: null }, data: { finalStatus } })
}

// Tous jobs confondus : le fil d'une cible montre son dernier run quel que soit le job.
export async function latestRunOfTarget(
  target: Exclude<JobRunTarget, { kind: "page" }>,
  db: Prisma.TransactionClient = prisma,
): Promise<JobRunRef | null> {
  return db.crmJobRun.findFirst({
    where: matchOf(target),
    orderBy: [...MOST_RECENT_FIRST],
    select: { runId: true, job: true },
  })
}

/** Le dernier run d'une cible, et le lead auquel il est rattaché (un ajout terminé), `null` sinon. */
export interface TargetRunRef extends JobRunRef {
  readonly personId: string | null
  readonly finalStatus: JobRunFinalStatus | null
}

export async function latestRunsByTarget(
  kind: keyof typeof TARGET_COLUMNS,
  since?: Date,
): Promise<ReadonlyMap<string, TargetRunRef>> {
  const column = TARGET_COLUMNS[kind]
  const rows = await prisma.crmJobRun.findMany({
    where: {
      [column]: { not: null },
      ...(since === undefined ? {} : { createdAt: { gte: since } }),
    },
    orderBy: [...MOST_RECENT_FIRST],
    distinct: [column],
    select: {
      runId: true,
      job: true,
      companyId: true,
      personId: true,
      candidateId: true,
      finalStatus: true,
    },
  })
  return new Map(
    rows.flatMap((row) => {
      const targetId = row[column]
      return targetId === null
        ? []
        : [
            [
              targetId,
              {
                runId: row.runId,
                job: row.job,
                personId: row.personId,
                finalStatus: row.finalStatus,
              },
            ] as const,
          ]
    }),
  )
}

export async function jobRunOf(
  runId: string,
): Promise<{ job: CrmJob; target: JobRunTarget } | null> {
  const row = await prisma.crmJobRun.findUnique({
    where: { runId },
    select: { job: true, companyId: true, personId: true, candidateId: true, opportunityId: true },
  })
  return row === null ? null : { job: row.job, target: targetOf(row) }
}

// `personId: null` : un run déjà rattaché garde sa personne, un rejeu ne le déplace pas.
export async function attachPersonToRun(runId: string, personId: PersonId): Promise<void> {
  await prisma.crmJobRun.updateMany({ where: { runId, personId: null }, data: { personId } })
}

/**
 * Rattache à son lead chaque ajout terminé qui n'a pas encore de personne : le run d'un ajout naît sans cible,
 * le lead n'existe qu'à la fin. Actif, purgé ou agent-os injoignable : le run reste tel quel, une prochaine
 * lecture le retente. Lu terminé, il garde son état final et n'est plus relu.
 */
export async function settleAddLeadRuns(now: Date): Promise<void> {
  const pending = await prisma.crmJobRun.findMany({
    where: {
      job: "ADD_LEAD",
      personId: null,
      finalStatus: null,
      createdAt: { gte: runRetentionCutoff(now) },
    },
    select: { runId: true },
  })
  const reads = await Promise.all(
    pending.map(async ({ runId }) => ({ runId, result: await getRun(runId) })),
  )
  for (const { runId, result } of reads) {
    const finalStatus = result.ok ? finalStatusOf(result.value.status) : null
    if (!result.ok || finalStatus === null) continue
    const personId = finalStatus === "DONE" ? createdLeadId(result.value.entities) : null
    if (personId !== null && (await rowExists(prisma.person, { id: personId }))) {
      await attachPersonToRun(runId, personId)
    }
    // Après le rattachement : un arrêt entre les deux laisse l'ajout à relire, jamais terminé sans son lead.
    await recordFinalStatus(runId, finalStatus)
  }
}
