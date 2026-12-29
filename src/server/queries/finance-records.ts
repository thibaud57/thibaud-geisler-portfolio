import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import {
  loanIdSchema,
  placementIdSchema,
  type LoanBalanceId,
  type LoanDocumentId,
  type LoanPhaseId,
  type PlacementStatementId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import {
  loanBalanceSelect,
  loanDocumentSelect,
  loanPhaseSelect,
  statementSelect,
  withStoredFile,
} from "@/server/queries/finances"

// Les enfants d'un prêt et d'un placement, lus un à un : la version est celle du parent, que leurs écritures verrouillent.
const parentSelect = { id: true, name: true, updatedAt: true } as const

type ParentRow = Readonly<Prisma.LoanGetPayload<{ select: typeof parentSelect }>>

const withParent = <TId extends string>(parent: ParentRow, parentId: TId) => ({
  parentId,
  parentName: parent.name,
  version: recordVersion([parent.updatedAt]),
})

const ofLoan = (loan: ParentRow) => withParent(loan, loanIdSchema.parse(loan.id))

export async function findLoanPhaseRecord(id: LoanPhaseId) {
  const row = await prisma.loanPhase.findUnique({
    where: { id },
    select: { ...loanPhaseSelect, loan: { select: parentSelect } },
  })
  if (!row) return null
  const { loan, ...phase } = row
  return { ...phase, id, ...ofLoan(loan) }
}

export async function findLoanBalanceRecord(id: LoanBalanceId) {
  const row = await prisma.loanBalance.findUnique({
    where: { id },
    select: { ...loanBalanceSelect, loan: { select: parentSelect } },
  })
  if (!row) return null
  const { loan, ...balance } = row
  return { ...balance, id, ...ofLoan(loan) }
}

export async function findLoanDocumentRecord(id: LoanDocumentId) {
  const row = await prisma.loanDocument.findUnique({
    where: { id },
    select: { ...loanDocumentSelect, loan: { select: parentSelect } },
  })
  if (!row) return null
  const { loan, ...document } = row
  return { ...document, id, ...ofLoan(loan) }
}

export async function findStatementRecord(id: PlacementStatementId) {
  const row = await prisma.placementStatement.findUnique({
    where: { id },
    select: { ...statementSelect, placement: { select: parentSelect } },
  })
  if (!row) return null
  const { placement, ...statement } = row
  return {
    ...withStoredFile(statement),
    id,
    ...withParent(placement, placementIdSchema.parse(placement.id)),
  }
}
