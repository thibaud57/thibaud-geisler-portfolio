import "server-only"

import type { CrmJob, Prisma } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { companyIdSchema, personIdSchema, type CompanyId, type PersonId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { rowExists } from "@/lib/server-utils"

export type JobRunTarget =
  | { kind: "company"; companyId: CompanyId }
  | { kind: "person"; personId: PersonId }
  | { kind: "page" }

// `id` (uuid v7, ordonné dans le temps) départage deux runs enregistrés dans la même milliseconde.
const MOST_RECENT_FIRST = [{ createdAt: "desc" }, { id: "desc" }] as const

const columnsOf = (target: JobRunTarget) => {
  switch (target.kind) {
    case "company":
      return { companyId: target.companyId, personId: null }
    case "person":
      return { companyId: null, personId: target.personId }
    case "page":
      return { companyId: null, personId: null }
    default:
      return assertNever(target)
  }
}

const targetOf = (row: { companyId: string | null; personId: string | null }): JobRunTarget =>
  row.companyId !== null
    ? { kind: "company", companyId: companyIdSchema.parse(row.companyId) }
    : row.personId !== null
      ? { kind: "person", personId: personIdSchema.parse(row.personId) }
      : { kind: "page" }

// Le FK de `recordJobRun` lèverait sans message pour une fiche supprimée pendant que l'admin lisait la page.
export const companyExists = (
  companyId: CompanyId,
  db: Prisma.TransactionClient = prisma,
): Promise<boolean> => rowExists(db.company, { id: companyId })

/**
 * Sérialise les lancements d'une même fiche jusqu'à la fin de la transaction : « dernier run actif ? »
 * puis « créer le run » ne forment une décision atomique que sous ce verrou (deux onglets, liste et détail).
 * Premier ordre de la transaction : le verrou pris, les lectures suivantes voient le run de l'autre lancement.
 */
export async function lockCompanyLaunches(
  db: Prisma.TransactionClient,
  companyId: CompanyId,
): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`launch:${companyId}`}))`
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

export async function latestCompanyRunIds(job: CrmJob): Promise<ReadonlyMap<CompanyId, string>> {
  const rows = await prisma.crmJobRun.findMany({
    where: { job, companyId: { not: null } },
    orderBy: [...MOST_RECENT_FIRST],
    distinct: ["companyId"],
    select: { companyId: true, runId: true },
  })
  return new Map(
    rows.flatMap((row) =>
      row.companyId === null ? [] : [[companyIdSchema.parse(row.companyId), row.runId] as const],
    ),
  )
}

export async function latestRunIdOf(
  job: CrmJob,
  target: JobRunTarget,
  db: Prisma.TransactionClient = prisma,
): Promise<string | null> {
  const row = await db.crmJobRun.findFirst({
    where: { job, ...columnsOf(target) },
    orderBy: [...MOST_RECENT_FIRST],
    select: { runId: true },
  })
  return row?.runId ?? null
}

export async function jobRunOf(
  runId: string,
): Promise<{ job: CrmJob; target: JobRunTarget } | null> {
  const row = await prisma.crmJobRun.findUnique({
    where: { runId },
    select: { job: true, companyId: true, personId: true },
  })
  return row === null ? null : { job: row.job, target: targetOf(row) }
}
