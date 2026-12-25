import "server-only"

import type { Expense, Prisma } from "@/generated/prisma/client"
import { compareExpenseNames } from "@/lib/finances/expenses"
import { expenseIdSchema, purchaseIdSchema, type ExpenseId, type PurchaseId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import { findPurchasesForAdmin, type AdminPurchase } from "@/server/queries/comptabilite"
import { findCompanyOptions, type CompanyOption } from "@/server/queries/companies"
import { companyRefSelect, type CompanyRef } from "@/server/queries/company-ref"

export interface AdminExpense extends Readonly<
  Omit<Expense, "id" | "companyId" | "createdAt" | "updatedAt">
> {
  readonly id: ExpenseId
  readonly version: string
  readonly company: CompanyRef | null
  // Factures rattachées à la ligne, la plus récente d'abord.
  readonly purchases: readonly { readonly id: PurchaseId; readonly label: string }[]
}

const adminExpenseSelect = {
  id: true,
  name: true,
  usage: true,
  category: true,
  frequency: true,
  amountCents: true,
  firstChargeOn: true,
  endsOn: true,
  notes: true,
  updatedAt: true,
  company: { select: companyRefSelect },
  purchases: { select: { id: true, label: true }, orderBy: [{ issuedOn: "desc" }, { id: "desc" }] },
} as const satisfies Prisma.ExpenseSelect

export interface BudgetData {
  readonly expenses: readonly AdminExpense[]
  readonly companies: readonly CompanyOption[]
  readonly purchases: readonly AdminPurchase[]
}

export async function findBudgetForAdmin(now: Date): Promise<BudgetData> {
  const [rows, companies, purchases] = await Promise.all([
    prisma.expense.findMany({ select: adminExpenseSelect }),
    findCompanyOptions(),
    findPurchasesForAdmin(now),
  ])
  return {
    expenses: rows
      .toSorted(compareExpenseNames)
      .map(({ id, updatedAt, purchases: linked, ...expense }) => ({
        ...expense,
        id: expenseIdSchema.parse(id),
        version: recordVersion([updatedAt]),
        purchases: linked.map((purchase) => ({
          id: purchaseIdSchema.parse(purchase.id),
          label: purchase.label,
        })),
      })),
    companies,
    purchases,
  }
}
