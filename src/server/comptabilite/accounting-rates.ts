import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { accountingRateIdSchema, type AccountingRateId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { AccountingRateInput } from "@/lib/schemas/accounting-rate"
import { isPrismaError, violatedConstraint } from "@/lib/server-utils"
import { writeItem } from "@/server/missions/workstream-writes"
import { findPublisherId, PUBLISHER_SLUG } from "@/server/queries/legal"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

export type AccountingRateError =
  { code: "not_found" } | { code: "publisher_not_found" } | { code: "rate_date_taken" } | StaleError

// Éditeur unique : ses taux sont les seuls, et une base sans éditeur n'en a aucun.
const PUBLISHER_RATES = {
  publisher: { legalEntity: { slug: PUBLISHER_SLUG } },
} as const satisfies Prisma.AccountingRateWhereInput

export function readPublisherRates(client: Prisma.TransactionClient = prisma) {
  return client.accountingRate.findMany({
    where: PUBLISHER_RATES,
    orderBy: { validFrom: "asc" },
    select: {
      id: true,
      validFrom: true,
      contributionRateBp: true,
      withAcre: true,
      taxProvisionRateBp: true,
      microCeilingCents: true,
      updatedAt: true,
    },
  })
}

export async function hasPublisherRate(id: AccountingRateId): Promise<boolean> {
  const found = await prisma.accountingRate.findFirst({
    where: { ...PUBLISHER_RATES, id },
    select: { id: true },
  })
  return found !== null
}

// Attribution par contrainte : seule l'unicité (éditeur, date d'effet) vaut « date déjà prise ».
function isDateTaken(err: unknown): boolean {
  return isPrismaError(err, "P2002") && (violatedConstraint(err)?.includes("validFrom") ?? false)
}

export async function createAccountingRate(
  input: AccountingRateInput,
): Promise<
  DomainResult<
    { id: AccountingRateId },
    Extract<AccountingRateError, { code: "publisher_not_found" | "rate_date_taken" }>
  >
> {
  const publisherId = await findPublisherId()
  if (!publisherId) return fail({ code: "publisher_not_found" })

  try {
    const created = await prisma.accountingRate.create({
      data: { ...input, publisherId },
      select: { id: true },
    })
    return ok({ id: accountingRateIdSchema.parse(created.id) })
  } catch (err) {
    if (isDateTaken(err)) return fail({ code: "rate_date_taken" })
    throw err
  }
}

export async function updateAccountingRate(
  id: AccountingRateId,
  patch: Partial<AccountingRateInput>,
  expectedVersion?: string,
): Promise<DomainResult<{ id: AccountingRateId }, AccountingRateError>> {
  try {
    return await prisma.$transaction(
      async (tx): Promise<DomainResult<{ id: AccountingRateId }, AccountingRateError>> => {
        await lockRow(tx, "AccountingRate", id)
        const stored = await tx.accountingRate.findUnique({
          where: { id },
          select: { updatedAt: true },
        })
        const version = checkRowVersion(stored, expectedVersion)
        if (!version.ok) return version
        if (!stored) return fail({ code: "not_found" })

        await tx.accountingRate.update({ where: { id }, data: patch })
        return ok({ id })
      },
    )
  } catch (err) {
    if (isDateTaken(err)) return fail({ code: "rate_date_taken" })
    throw err
  }
}

export function deleteAccountingRate(
  id: AccountingRateId,
): Promise<DomainResult<true, { code: "not_found" }>> {
  return writeItem(() => prisma.accountingRate.delete({ where: { id } }))
}
