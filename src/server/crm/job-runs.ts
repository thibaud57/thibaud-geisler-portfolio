import "server-only"

import type { CrmJob, Prisma } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import {
  companyIdSchema,
  personIdSchema,
  sourcingCandidateIdSchema,
  type CompanyId,
  type PersonId,
  type SourcingCandidateId,
} from "@/lib/ids"
import { createdLeadId, runRetentionCutoff } from "@/lib/agent-jobs/jobs"
import { prisma } from "@/lib/prisma"
import { rowExists } from "@/lib/server-utils"
import { getRun } from "@/server/agent-os/client"

export type JobRunTarget =
  | { kind: "company"; companyId: CompanyId }
  | { kind: "person"; personId: PersonId }
  | { kind: "candidate"; candidateId: SourcingCandidateId }
  | { kind: "page" }

export interface JobRunRef {
  readonly runId: string
  readonly job: CrmJob
}

// `id` (uuid v7, ordonné dans le temps) départage deux runs enregistrés dans la même milliseconde.
const MOST_RECENT_FIRST = [{ createdAt: "desc" }, { id: "desc" }] as const

const NO_TARGET = { companyId: null, personId: null, candidateId: null } as const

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
}): JobRunTarget =>
  row.companyId !== null
    ? { kind: "company", companyId: companyIdSchema.parse(row.companyId) }
    : row.personId !== null
      ? { kind: "person", personId: personIdSchema.parse(row.personId) }
      : row.candidateId !== null
        ? { kind: "candidate", candidateId: sourcingCandidateIdSchema.parse(row.candidateId) }
        : { kind: "page" }

const TARGET_COLUMNS = {
  company: "companyId",
  person: "personId",
  candidate: "candidateId",
} as const

/**
 * Sérialise les lancements d'une même cible jusqu'à la fin de la transaction : « dernier run actif ? »
 * puis « créer le run » ne forment une décision atomique que sous ce verrou (deux onglets, liste et détail).
 * `scope` nomme la cible : une fiche (`company:<id>`, `person:<id>`) ou un job de page (`page:<job>`).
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

export async function latestRunIdOf(
  job: CrmJob,
  target: JobRunTarget,
  db: Prisma.TransactionClient = prisma,
): Promise<string | null> {
  const row = await db.crmJobRun.findFirst({
    where: { job, ...matchOf(target) },
    orderBy: [...MOST_RECENT_FIRST],
    select: { runId: true },
  })
  return row?.runId ?? null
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
    select: { runId: true, job: true, companyId: true, personId: true, candidateId: true },
  })
  return new Map(
    rows.flatMap((row) => {
      const targetId = row[column]
      return targetId === null
        ? []
        : [[targetId, { runId: row.runId, job: row.job, personId: row.personId }] as const]
    }),
  )
}

export async function jobRunOf(
  runId: string,
): Promise<{ job: CrmJob; target: JobRunTarget } | null> {
  const row = await prisma.crmJobRun.findUnique({
    where: { runId },
    select: { job: true, companyId: true, personId: true, candidateId: true },
  })
  return row === null ? null : { job: row.job, target: targetOf(row) }
}

// `personId: null` : un run déjà rattaché garde sa personne, un rejeu ne le déplace pas.
export async function attachPersonToRun(runId: string, personId: PersonId): Promise<void> {
  await prisma.crmJobRun.updateMany({ where: { runId, personId: null }, data: { personId } })
}

/**
 * Rattache à son lead chaque ajout terminé qui n'a pas encore de personne : le run d'un ajout naît sans cible,
 * le lead n'existe qu'à la fin. Actif, en échec, purgé ou agent-os injoignable : le run reste tel quel, une
 * prochaine lecture le retente.
 */
export async function settleAddLeadRuns(now: Date): Promise<void> {
  const pending = await prisma.crmJobRun.findMany({
    where: { job: "ADD_LEAD", personId: null, createdAt: { gte: runRetentionCutoff(now) } },
    select: { runId: true },
  })
  const reads = await Promise.all(
    pending.map(async ({ runId }) => ({ runId, result: await getRun(runId) })),
  )
  for (const { runId, result } of reads) {
    if (!result.ok || result.value.status !== "done") continue
    const personId = createdLeadId(result.value.entities)
    if (personId !== null && (await rowExists(prisma.person, { id: personId }))) {
      await attachPersonToRun(runId, personId)
    }
  }
}
