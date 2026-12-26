import "server-only"

import { bankAccountIdSchema, type BankAccountId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { BankAccountInput } from "@/lib/schemas/bank-account"
import { writeItem } from "@/server/missions/workstream-writes"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { refusingGoneCompany } from "./company-link"

export type BankAccountWriteError = NotFound | StaleError | { code: "company_not_found" }

export function createBankAccount(
  input: BankAccountInput,
): Promise<DomainResult<{ id: BankAccountId }, BankAccountWriteError>> {
  return refusingGoneCompany(async () => {
    const created = await prisma.bankAccount.create({ data: input, select: { id: true } })
    return ok({ id: bankAccountIdSchema.parse(created.id) })
  })
}

export function updateBankAccount(
  id: BankAccountId,
  input: BankAccountInput,
  expectedVersion?: string,
): Promise<DomainResult<{ id: BankAccountId }, BankAccountWriteError>> {
  return refusingGoneCompany(() =>
    prisma.$transaction(
      async (tx): Promise<DomainResult<{ id: BankAccountId }, BankAccountWriteError>> => {
        await lockRow(tx, "BankAccount", id)
        const stored = await tx.bankAccount.findUnique({
          where: { id },
          select: { updatedAt: true },
        })
        const version = checkRowVersion(stored, expectedVersion)
        if (!version.ok) return version
        if (!stored) return fail({ code: "not_found" })

        await tx.bankAccount.update({ where: { id }, data: input })
        return ok({ id })
      },
    ),
  )
}

export function deleteBankAccount(id: BankAccountId): Promise<DomainResult<true, NotFound>> {
  return writeItem(() => prisma.bankAccount.delete({ where: { id } }))
}
