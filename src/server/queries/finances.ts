import "server-only"

import type {
  BankAccount,
  Expense,
  Loan,
  LoanDocument,
  Placement,
  Prisma,
} from "@/generated/prisma/client"
import type { LoanBalanceLine, LoanPhaseLine } from "@/lib/finances/loans"
import type { StatementLine } from "@/lib/finances/placements"
import {
  bankAccountIdSchema,
  expenseIdSchema,
  loanBalanceIdSchema,
  loanDocumentIdSchema,
  loanIdSchema,
  loanPhaseIdSchema,
  placementIdSchema,
  placementStatementIdSchema,
  purchaseIdSchema,
  type BankAccountId,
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

export interface AdminBankAccount extends Readonly<
  Omit<BankAccount, "id" | "companyId" | "createdAt" | "updatedAt">
> {
  readonly id: BankAccountId
  readonly version: string
  readonly company: CompanyRef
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

// Les enfants se lisent avec leur parent ou un à un : les mêmes colonnes des deux côtés.
export const loanPhaseSelect = {
  id: true,
  nature: true,
  startsOn: true,
  endsOn: true,
  rateBp: true,
  paymentCents: true,
  insuranceCents: true,
} as const satisfies Prisma.LoanPhaseSelect

export const loanBalanceSelect = {
  id: true,
  on: true,
  balanceCents: true,
} as const satisfies Prisma.LoanBalanceSelect

export const loanDocumentSelect = {
  id: true,
  fileKey: true,
  fileName: true,
  size: true,
} as const satisfies Prisma.LoanDocumentSelect

export const statementSelect = {
  id: true,
  on: true,
  valueCents: true,
  paidInCents: true,
  fileKey: true,
  fileName: true,
  size: true,
} as const satisfies Prisma.PlacementStatementSelect

export const withStoredFile = <T extends Parameters<typeof toStoredFile>[0]>({
  fileKey,
  fileName,
  size,
  ...row
}: T) => ({ ...row, file: toStoredFile({ fileKey, fileName, size }) })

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
  phases: { select: loanPhaseSelect, orderBy: { startsOn: "asc" } },
  balances: { select: loanBalanceSelect, orderBy: { on: "desc" } },
  documents: { select: loanDocumentSelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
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
  statements: { select: statementSelect, orderBy: { on: "desc" } },
} as const satisfies Prisma.PlacementSelect

const adminBankAccountSelect = {
  id: true,
  name: true,
  kind: true,
  balanceCents: true,
  balanceOn: true,
  notes: true,
  updatedAt: true,
  company: { select: companyRefSelect },
} as const satisfies Prisma.BankAccountSelect

export async function findAdminBankAccounts(): Promise<readonly AdminBankAccount[]> {
  const rows = await prisma.bankAccount.findMany({ select: adminBankAccountSelect })
  return rows.toSorted(compareNames).map(({ id, updatedAt, ...account }) => ({
    ...account,
    id: bankAccountIdSchema.parse(id),
    version: recordVersion([updatedAt]),
  }))
}

export async function findAdminExpenses(): Promise<readonly AdminExpense[]> {
  const rows = await prisma.expense.findMany({ select: adminExpenseSelect })
  return rows.toSorted(compareNames).map(({ id, updatedAt, purchases, ...expense }) => ({
    ...expense,
    id: expenseIdSchema.parse(id),
    version: recordVersion([updatedAt]),
    purchases: purchases.map((purchase) => ({
      id: purchaseIdSchema.parse(purchase.id),
      label: purchase.label,
    })),
  }))
}

export async function findExpenseLabel(id: ExpenseId) {
  const row = await prisma.expense.findUnique({ where: { id }, select: { name: true } })
  return row && { label: row.name }
}

export async function findBankAccountLabel(id: BankAccountId) {
  const row = await prisma.bankAccount.findUnique({ where: { id }, select: { name: true } })
  return row && { label: row.name }
}

export async function findLoanLabel(id: LoanId) {
  const row = await prisma.loan.findUnique({ where: { id }, select: { name: true } })
  return row && { label: row.name }
}

// Partagée par l'écran Dettes et le Budget.
export async function findAdminLoans(
  where: Prisma.LoanWhereInput = {},
): Promise<readonly AdminLoan[]> {
  const rows = await prisma.loan.findMany({ where, select: adminLoanSelect })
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

export async function findAdminLoan(id: LoanId): Promise<AdminLoan | null> {
  return (await findAdminLoans({ id }))[0] ?? null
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

export async function findPlacementLabel(id: PlacementId) {
  const row = await prisma.placement.findUnique({ where: { id }, select: { name: true } })
  return row && { label: row.name }
}

// Partagée par l'écran Investissement et le Budget.
export async function findAdminPlacements(
  where: Prisma.PlacementWhereInput = {},
): Promise<readonly AdminPlacement[]> {
  const rows = await prisma.placement.findMany({ where, select: adminPlacementSelect })
  return rows.toSorted(compareNames).map(({ id, updatedAt, statements, ...placement }) => ({
    ...placement,
    id: placementIdSchema.parse(id),
    version: recordVersion([updatedAt]),
    statements: statements.map((statement) => ({
      ...withStoredFile(statement),
      id: placementStatementIdSchema.parse(statement.id),
    })),
  }))
}

export async function findAdminPlacement(id: PlacementId): Promise<AdminPlacement | null> {
  return (await findAdminPlacements({ id }))[0] ?? null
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

export interface BudgetSources {
  readonly expenses: readonly AdminExpense[]
  readonly loans: readonly AdminLoan[]
  readonly placements: readonly AdminPlacement[]
}

// Partagée par le Budget et la Trésorerie : minimum vital et épargne, sans les achats.
export async function readBudgetSources(): Promise<BudgetSources> {
  const [expenses, loans, placements] = await Promise.all([
    findAdminExpenses(),
    findAdminLoans(),
    findAdminPlacements(),
  ])
  return { expenses, loans, placements }
}

export interface BudgetData extends BudgetSources {
  readonly companies: readonly CompanyOption[]
  readonly purchases: readonly AdminPurchase[]
}

export async function findBudgetForAdmin(now: Date): Promise<BudgetData> {
  const [sources, companies, purchases] = await Promise.all([
    readBudgetSources(),
    findCompanyOptions(),
    findPurchasesForAdmin(now),
  ])
  return { ...sources, companies, purchases }
}
