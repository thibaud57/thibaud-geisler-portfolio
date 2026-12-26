import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { loanBalanceIdSchema, loanPhaseIdSchema, placementStatementIdSchema } from "@/lib/ids"
import { recordVersion } from "@/lib/record-version"
import { prisma, resetDatabase, seedLoan, seedLoanDocument, seedPlacement } from "@/testing/prisma"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"

import {
  findLoanBalanceRecord,
  findLoanDocumentRecord,
  findLoanPhaseRecord,
  findStatementRecord,
} from "./finance-records"

beforeEach(() => resetDatabase(FINANCE_TEST_TABLES))

const loanParent = async (parentId: string) => {
  const { updatedAt } = await prisma.loan.findUniqueOrThrow({ where: { id: parentId } })
  return { parentId, parentName: "Prêt auto", version: recordVersion([updatedAt]) }
}

describe("finance records", () => {
  it.each([
    {
      child: "a phase",
      seed: async () => {
        const loanId = await seedLoan()
        const { id } = await prisma.loanPhase.findFirstOrThrow()
        return {
          read: () => findLoanPhaseRecord(loanPhaseIdSchema.parse(id)),
          expected: { id, nature: "AMORTISSEMENT", ...(await loanParent(loanId)) },
        }
      },
    },
    {
      child: "a balance",
      seed: async () => {
        const loanId = await seedLoan()
        const { id } = await prisma.loanBalance.findFirstOrThrow()
        return {
          read: () => findLoanBalanceRecord(loanBalanceIdSchema.parse(id)),
          expected: { id, balanceCents: 300000, ...(await loanParent(loanId)) },
        }
      },
    },
    {
      child: "a document",
      seed: async () => {
        const loanId = await seedLoan()
        const id = await seedLoanDocument(loanId)
        return {
          read: () => findLoanDocumentRecord(id),
          expected: { id, fileName: "offre.pdf", ...(await loanParent(loanId)) },
        }
      },
    },
    {
      child: "a statement",
      seed: async () => {
        const parentId = await seedPlacement({
          statements: [
            {
              on: isoDayToDate("2026-12-31"),
              valueCents: 1850000,
              fileKey: "freelance/finances/placements/rapport.pdf",
              fileName: "rapport.pdf",
              size: 2048,
            },
          ],
        })
        const { id } = await prisma.placementStatement.findFirstOrThrow()
        const { updatedAt } = await prisma.placement.findUniqueOrThrow({ where: { id: parentId } })
        return {
          read: () => findStatementRecord(placementStatementIdSchema.parse(id)),
          expected: {
            id,
            file: { fileName: "rapport.pdf" },
            parentId,
            parentName: "ETF Monde",
            version: recordVersion([updatedAt]),
          },
        }
      },
    },
  ])("reads a child with the name of its parent ($child)", async ({ seed }) => {
    const { read, expected } = await seed()

    const found = await read()

    expect(found).toMatchObject(expected)
  })
})
