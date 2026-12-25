import "server-only"

import { expenseIdSchema, type ExpenseId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { ExpenseInput } from "@/lib/schemas/expense"
import { isPrismaError, violatedConstraint } from "@/lib/server-utils"
import { writeItem } from "@/server/missions/workstream-writes"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

export type ExpenseWriteError =
  NotFound | StaleError | { code: "company_not_found" } | { code: "usage_has_purchases" }

function isCompanyGone(err: unknown): boolean {
  return isPrismaError(err, "P2003") && (violatedConstraint(err)?.includes("companyId") ?? false)
}

export async function createExpense(
  input: ExpenseInput,
): Promise<DomainResult<{ id: ExpenseId }, ExpenseWriteError>> {
  try {
    const created = await prisma.expense.create({ data: input, select: { id: true } })
    return ok({ id: expenseIdSchema.parse(created.id) })
  } catch (err) {
    if (isCompanyGone(err)) return fail({ code: "company_not_found" })
    throw err
  }
}

export async function updateExpense(
  id: ExpenseId,
  input: ExpenseInput,
  expectedVersion?: string,
): Promise<DomainResult<{ id: ExpenseId }, ExpenseWriteError>> {
  try {
    return await prisma.$transaction(
      async (tx): Promise<DomainResult<{ id: ExpenseId }, ExpenseWriteError>> => {
        await lockRow(tx, "Expense", id)
        const stored = await tx.expense.findUnique({
          where: { id },
          select: { updatedAt: true },
        })
        const version = checkRowVersion(stored, expectedVersion)
        if (!version.ok) return version
        if (!stored) return fail({ code: "not_found" })
        // Compté sous le verrou de la dépense, que toute écriture qui lui rattache un achat prend d'abord.
        if (input.usage === "PERSO" && (await tx.purchase.count({ where: { expenseId: id } }))) {
          return fail({ code: "usage_has_purchases" })
        }

        await tx.expense.update({ where: { id }, data: input })
        return ok({ id })
      },
    )
  } catch (err) {
    if (isCompanyGone(err)) return fail({ code: "company_not_found" })
    throw err
  }
}

export function deleteExpense(id: ExpenseId): Promise<DomainResult<true, NotFound>> {
  return writeItem(() => prisma.expense.delete({ where: { id } }))
}
