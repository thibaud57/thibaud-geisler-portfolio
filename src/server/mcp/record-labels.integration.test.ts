import { beforeEach, describe, expect, it } from "vitest"

import { recordTypeOf } from "@/lib/admin/record-types"
import { recordKeyOf, type RecordRef } from "@/lib/schemas/record-labels"
import { statement } from "@/testing/finances"
import {
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedAction,
  seedBankAccount,
  seedClientMission,
  seedClientPhase,
  seedCompany,
  seedEngagementNote,
  seedExpense,
  seedForecastScenario,
  seedInterview,
  seedLeadAt,
  seedLoan,
  seedLoanDocument,
  seedOptedOutLead,
  seedPlacement,
  seedWorkstream,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES, FINANCE_TEST_TABLES } from "@/testing/test-tables"

import { findRecordLabels, NAMED_ENTITIES } from "./record-labels"

const readLabel = async (ref: RecordRef) => (await findRecordLabels([ref])).get(recordKeyOf(ref))

beforeEach(() => resetDatabase(ACCOUNTING_TEST_TABLES))

describe("findRecordLabels", () => {
  it.each([
    {
      record: "a company",
      label: "Acme",
      seed: async () => ({ entity: "company", id: (await seedCompany()).id }),
    },
    {
      record: "a lead",
      label: "Jane Doe",
      seed: async () => ({ entity: "lead", id: (await seedLeadAt({})).id }),
    },
    {
      record: "a prospecting action",
      label: "Relance proposition",
      seed: async () => {
        const lead = await seedLeadAt({})
        return { entity: "prospecting-action", id: (await seedAction(lead.id)).id }
      },
    },
    {
      record: "a mission",
      label: "Plateforme data",
      seed: async () => ({ entity: "mission", id: (await seedClientMission()).opportunityId }),
    },
    {
      record: "an invoice",
      label: "F202701-1",
      seed: async () => {
        const { invoice } = await seedClientPhase()
        return { entity: "invoice", id: await invoice() }
      },
    },
    {
      record: "an interview with a person who opted out",
      label: "Entretien 1 · Technique",
      seed: async () => {
        const { opportunityId } = await seedClientMission()
        const person = await seedOptedOutLead()
        const interview = await seedInterview(opportunityId, "CLIENT_FINAL", {
          correspondents: { connect: { id: person.id } },
        })
        return { entity: "interview", id: interview.id }
      },
    },
  ])("finds the label of a record ($record)", async ({ seed, label }) => {
    const ref = await seed()

    const found = await readLabel(ref)

    expect(found).toEqual({ label })
  })

  it.each([
    { record: "a missing record", entity: "company", id: "missing" },
    { record: "an unknown type", entity: "unknown", id: "missing" },
    { record: "an empty id", entity: "lead", id: "" },
    { record: "an unreadable id", entity: "company", id: "a\u0000b" },
  ])("returns null for a missing record ($record)", async ({ entity, id }) => {
    const found = await readLabel({ entity, id })

    expect(found).toBeNull()
  })

  it.each([
    {
      record: "a person who opted out",
      seed: async () => ({ entity: "lead", id: (await seedOptedOutLead()).id }),
    },
    {
      record: "an action of a person who opted out",
      seed: async () => {
        const lead = await seedOptedOutLead()
        const action = await seedAction(lead.id, { title: "Relance john.roe@example.com" })
        return { entity: "prospecting-action", id: action.id }
      },
    },
    {
      record: "an engagement note",
      seed: async () => {
        const { opportunityId } = await seedClientMission()
        await prisma.engagementJournal.create({ data: { opportunityId } })
        return { entity: "engagement-note", id: await seedEngagementNote(opportunityId) }
      },
    },
    {
      record: "a workstream note",
      seed: async () => {
        const { opportunityId } = await seedClientMission()
        const workstreamId = await seedWorkstream(opportunityId)
        const note = await prisma.workstreamNote.create({
          data: { workstreamId, date: new Date("2027-01-04"), text: "Point d'étape" },
        })
        return { entity: "workstream-note", id: note.id }
      },
    },
    {
      record: "an accounting rate",
      seed: async () => ({ entity: "accounting-rate", id: await seedAccountingRate() }),
    },
  ])("leaves a record unnamed ($record)", async ({ seed }) => {
    const ref = await seed()

    const found = await readLabel(ref)

    expect(found).toEqual({ label: null })
  })

  it("finds nothing for a malformed id, whatever the type", async () => {
    const refs = NAMED_ENTITIES.map(({ entity }) => ({ entity, id: "not-an-id" }))

    const found = await findRecordLabels(refs)

    expect([...found.values()]).toEqual(refs.map(() => null))
  })

  describe("of the finances", () => {
    beforeEach(() => resetDatabase(FINANCE_TEST_TABLES))

    it("labels each finances record", async () => {
      const refs = [
        { entity: "expense", id: await seedExpense() },
        { entity: "loan", id: await seedLoan() },
        { entity: "placement", id: await seedPlacement() },
        { entity: "bank-account", id: await seedBankAccount() },
        { entity: "forecast-scenario", id: await seedForecastScenario() },
      ]

      const found = await findRecordLabels(refs)

      expect([...found.values()]).toEqual([
        { label: "Hébergement web" },
        { label: "Prêt auto" },
        { label: "ETF Monde" },
        { label: "Compte courant" },
        { label: "Trois jours par semaine" },
      ])
    })

    it("prefixes a child with its parent", async () => {
      const loanId = await seedLoan()
      await seedLoanDocument(loanId)
      await seedPlacement({ statements: [statement("2026-12-31", 1850000)] })
      const refs = [
        { entity: "loan-phase", id: (await prisma.loanPhase.findFirstOrThrow()).id },
        { entity: "loan-balance", id: (await prisma.loanBalance.findFirstOrThrow()).id },
        { entity: "loan-document", id: (await prisma.loanDocument.findFirstOrThrow()).id },
        {
          entity: "placement-statement",
          id: (await prisma.placementStatement.findFirstOrThrow()).id,
        },
      ]

      const found = await findRecordLabels(refs)

      expect([...found.values()]).toEqual([
        { label: "Prêt auto · Amortissement du 2025-03-10" },
        { label: "Prêt auto · 2027-03-10" },
        { label: "Prêt auto · offre.pdf" },
        { label: "ETF Monde · 2026-12-31" },
      ])
    })
  })

  it("names the type of every registered entity", () => {
    const unnamed = NAMED_ENTITIES.filter(({ entity }) => recordTypeOf(entity) === recordTypeOf(""))

    expect(unnamed).toEqual([])
  })
})
