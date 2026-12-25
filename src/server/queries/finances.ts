import "server-only"

import type { Expense, Loan, LoanDocument, Placement, Prisma } from "@/generated/prisma/client"
import type { LoanBalanceLine, LoanPhaseLine } from "@/lib/finances/loans"
import type { StatementLine } from "@/lib/finances/placements"
import {
  expenseIdSchema,
  loanBalanceIdSchema,
  loanDocumentIdSchema,
  loanIdSchema,
  loanPhaseIdSchema,
  placementIdSchema,
  placementStatementIdSchema,
  purchaseIdSchema,
  type ExpenseId,
  type LoanBalanceId,
  type LoanDocumentId,
  type LoanId,
  type LoanPhaseId,
  type PlacementId,
  type PlacementStatementId,
  type PurchaseId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import { compareNames } from "@/lib/text"
import { findPurchasesForAdmin, type AdminPurchase } from "@/server/queries/comptabilite"
import { findCompanyOptions, type CompanyOption } from "@/server/queries/companies"
import { companyRefSelect, type CompanyRef } from "@/server/queries/company-ref"
import { toStoredFile, type StoredFile } from "@/server/queries/stored-file"

export interface AdminExpense extends Readonly<
  Omit<Expense, "id" | "companyId" | "createdAt" | "updatedAt">
> {
  readonly id: ExpenseId
  readonly version: string
  readonly company: CompanyRef | null
  // Factures rattachées à la ligne, la plus récente d'abord.
  readonly purchases: readonly { readonly id: PurchaseId; readonly label: string }[]
}

export interface AdminLoan extends Readonly<
  Omit<Loan, "id" | "companyId" | "createdAt" | "updatedAt">
> {
  readonly id: LoanId
  readonly version: string
  readonly company: CompanyRef | null
  readonly phases: readonly (LoanPhaseLine & { readonly id: LoanPhaseId })[]
  readonly balances: readonly (LoanBalanceLine & { readonly id: LoanBalanceId })[]
  readonly documents: readonly (Readonly<Pick<LoanDocument, "fileKey" | "fileName" | "size">> & {
    readonly id: LoanDocumentId
  })[]
}

export interface AdminPlacement extends Readonly<
  Omit<Placement, "id" | "companyId" | "createdAt" | "updatedAt">
> {
  readonly id: PlacementId
  readonly version: string
  readonly company: CompanyRef
  // Du plus récent au plus ancien.
  readonly statements: readonly (StatementLine & {
    readonly id: PlacementStatementId
    readonly file: StoredFile | null
  })[]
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

const adminLoanSelect = {
  id: true,
  name: true,
  kind: true,
  direction: true,
  counterpartyName: true,
  capitalCents: true,
  startedOn: true,
  chargeDay: true,
  notes: true,
  updatedAt: true,
  company: { select: companyRefSelect },
  phases: {
    select: {
      id: true,
      nature: true,
      startsOn: true,
      endsOn: true,
      rateBp: true,
      paymentCents: true,
      insuranceCents: true,
    },
    orderBy: { startsOn: "asc" },
  },
  balances: { select: { id: true, on: true, balanceCents: true }, orderBy: { on: "desc" } },
  documents: {
    select: { id: true, fileKey: true, fileName: true, size: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
} as const satisfies Prisma.LoanSelect

const adminPlacementSelect = {
  id: true,
  name: true,
  category: true,
  vehicle: true,
  targetShare: true,
  monthlyPaymentCents: true,
  paymentDay: true,
  status: true,
  notes: true,
  updatedAt: true,
  company: { select: companyRefSelect },
  statements: {
    select: {
      id: true,
      on: true,
      valueCents: true,
      paidInCents: true,
      fileKey: true,
      fileName: true,
      size: true,
    },
    orderBy: { on: "desc" },
  },
} as const satisfies Prisma.PlacementSelect

// Partagée par l'écran Dettes et le Budget.
async function findAdminLoans(): Promise<readonly AdminLoan[]> {
  const rows = await prisma.loan.findMany({ select: adminLoanSelect })
  return rows
    .toSorted(compareNames)
    .map(({ id, updatedAt, phases, balances, documents, ...loan }) => ({
      ...loan,
      id: loanIdSchema.parse(id),
      version: recordVersion([updatedAt]),
      phases: phases.map((phase) => ({ ...phase, id: loanPhaseIdSchema.parse(phase.id) })),
      balances: balances.map((balance) => ({
        ...balance,
        id: loanBalanceIdSchema.parse(balance.id),
      })),
      documents: documents.map((document) => ({
        ...document,
        id: loanDocumentIdSchema.parse(document.id),
      })),
    }))
}

export interface LoansData {
  readonly loans: readonly AdminLoan[]
  // Toutes, sans filtre par type : n'importe laquelle peut prêter ou emprunter.
  readonly companies: readonly CompanyOption[]
}

export async function findLoansForAdmin(): Promise<LoansData> {
  const [loans, companies] = await Promise.all([findAdminLoans(), findCompanyOptions()])
  return { loans, companies }
}

// Partagée par l'écran Investissement et le Budget.
async function findAdminPlacements(): Promise<readonly AdminPlacement[]> {
  const rows = await prisma.placement.findMany({ select: adminPlacementSelect })
  return rows.toSorted(compareNames).map(({ id, updatedAt, statements, ...placement }) => ({
    ...placement,
    id: placementIdSchema.parse(id),
    version: recordVersion([updatedAt]),
    statements: statements.map(({ fileKey, fileName, size, ...statement }) => ({
      ...statement,
      id: placementStatementIdSchema.parse(statement.id),
      file: toStoredFile({ fileKey, fileName, size }),
    })),
  }))
}

export interface PlacementsData {
  readonly placements: readonly AdminPlacement[]
  // Toutes, sans filtre par type : n'importe laquelle peut être l'établissement.
  readonly companies: readonly CompanyOption[]
}

export async function findPlacementsForAdmin(): Promise<PlacementsData> {
  const [placements, companies] = await Promise.all([findAdminPlacements(), findCompanyOptions()])
  return { placements, companies }
}

export interface BudgetData {
  readonly expenses: readonly AdminExpense[]
  readonly loans: readonly AdminLoan[]
  readonly placements: readonly AdminPlacement[]
  readonly companies: readonly CompanyOption[]
  readonly purchases: readonly AdminPurchase[]
}

export async function findBudgetForAdmin(now: Date): Promise<BudgetData> {
  const [rows, loans, placements, companies, purchases] = await Promise.all([
    prisma.expense.findMany({ select: adminExpenseSelect }),
    findAdminLoans(),
    findAdminPlacements(),
    findCompanyOptions(),
    findPurchasesForAdmin(now),
  ])
  return {
    expenses: rows
      .toSorted(compareNames)
      .map(({ id, updatedAt, purchases: linked, ...expense }) => ({
        ...expense,
        id: expenseIdSchema.parse(id),
        version: recordVersion([updatedAt]),
        purchases: linked.map((purchase) => ({
          id: purchaseIdSchema.parse(purchase.id),
          label: purchase.label,
        })),
      })),
    loans,
    placements,
    companies,
    purchases,
  }
}
