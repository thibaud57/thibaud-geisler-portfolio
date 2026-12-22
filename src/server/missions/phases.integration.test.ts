import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { companyIdSchema, type CompanyId } from "@/lib/ids"
import type { MissionPhaseInput } from "@/lib/schemas/mission-phase"
import {
  companyIdOf,
  holdWrite,
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedClientMission,
  seedCompany,
  seedContractDocument,
  seedInvoice,
  seedMissionPhase,
  storedRecordVersion,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import { createMissionPhase, deleteMissionPhase, updateMissionPhase } from "./phases"

function phaseInput(
  contractorId: CompanyId,
  overrides: Partial<MissionPhaseInput> = {},
): MissionPhaseInput {
  return {
    label: "BDC T1",
    contractorId,
    startDate: isoDayToDate("2027-01-04"),
    endDate: isoDayToDate("2027-03-31"),
    dailyRate: 600,
    soldDays: 60,
    documentId: null,
    ...overrides,
  }
}

const storedPhase = (id: string) => prisma.missionPhase.findUniqueOrThrow({ where: { id } })

const storedVersion = (id: string) => storedRecordVersion(storedPhase(id))

// Acme cliente, Globex intermédiaire et cocontractant.
async function seedMission(status: "ACCEPTEE" | "PROPOSEE" = "ACCEPTEE") {
  const { globex, opportunityId } = await seedClientMission({ status })
  return { opportunityId, contractorId: globex }
}

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("createMissionPhase", () => {
  it("creates a phase on an accepted opportunity with its contractor", async () => {
    const { opportunityId, contractorId } = await seedMission()
    const documentId = await seedContractDocument(contractorId, {
      signedAt: isoDayToDate("2026-12-01"),
    })

    const result = await createMissionPhase(opportunityId, phaseInput(contractorId, { documentId }))

    const stored = await prisma.missionPhase.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      opportunityId,
      contractorId,
      documentId,
      label: "BDC T1",
      dailyRate: 600,
      soldDays: 60,
    })
  })

  it("refuses a phase on a non accepted opportunity", async () => {
    const { opportunityId, contractorId } = await seedMission("PROPOSEE")

    const result = await createMissionPhase(opportunityId, phaseInput(contractorId))

    expect(result).toEqual({ ok: false, error: { code: "opportunity_not_accepted" } })
    expect(await prisma.missionPhase.count()).toBe(0)
  })

  it("refuses a phase on an accepted opportunity under a CDI", async () => {
    const { globex, opportunityId } = await seedClientMission({ contract: "CDI" })

    const result = await createMissionPhase(opportunityId, phaseInput(globex))

    expect(result).toEqual({ ok: false, error: { code: "opportunity_not_accepted" } })
    expect(await prisma.missionPhase.count()).toBe(0)
  })

  it("reads the status under the opportunity lock", async () => {
    const { opportunityId, contractorId } = await seedMission()
    const status = await holdWrite((tx) =>
      tx.opportunity.update({ where: { id: opportunityId }, data: { status: "EN_PAUSE" } }),
    )

    const result = await status.resolveAfterCommit(
      createMissionPhase(opportunityId, phaseInput(contractorId)),
    )

    expect(result).toEqual({ ok: false, error: { code: "opportunity_not_accepted" } })
  })

  it("refuses a document belonging to another company", async () => {
    const { opportunityId, contractorId } = await seedMission()
    const initech = await seedCompany({ slug: "initech", name: "Initech" })
    const documentId = await seedContractDocument(companyIdOf(initech))

    const result = await createMissionPhase(opportunityId, phaseInput(contractorId, { documentId }))

    expect(result).toEqual({ ok: false, error: { code: "document_other_contractor" } })
    expect(await prisma.missionPhase.count()).toBe(0)
  })

  it("refuses an unknown contractor", async () => {
    const { opportunityId } = await seedMission()
    const unknown = companyIdSchema.parse("0198a000-0000-7000-8000-000000000000")

    const result = await createMissionPhase(opportunityId, phaseInput(unknown))

    expect(result).toEqual({ ok: false, error: { code: "contractor_not_found" } })
  })

  it("refuses a phase overlapping another phase of the mission", async () => {
    const { opportunityId, contractorId } = await seedMission()
    await seedMissionPhase(opportunityId, contractorId)

    const result = await createMissionPhase(
      opportunityId,
      phaseInput(contractorId, {
        startDate: isoDayToDate("2027-03-31"),
        endDate: isoDayToDate("2027-06-30"),
      }),
    )

    expect(result).toEqual({ ok: false, error: { code: "phase_overlap" } })
    expect(await prisma.missionPhase.count()).toBe(1)
  })

  it("accepts a phase starting the day after another phase and overlapping a phase of another mission", async () => {
    const { opportunityId, contractorId } = await seedMission()
    await seedMissionPhase(opportunityId, contractorId)
    const otherOpportunityId = await seedAcceptedOpportunity({ title: "Autre mission" })
    await seedMissionPhase(otherOpportunityId, contractorId, {
      startDate: isoDayToDate("2027-04-01"),
      endDate: isoDayToDate("2027-06-30"),
    })

    const result = await createMissionPhase(
      opportunityId,
      phaseInput(contractorId, {
        startDate: isoDayToDate("2027-04-01"),
        endDate: isoDayToDate("2027-06-30"),
      }),
    )

    expect(result.ok).toBe(true)
  })
})

describe("updateMissionPhase", () => {
  async function seedStoredPhase() {
    const { opportunityId, contractorId } = await seedMission()
    const id = await seedMissionPhase(opportunityId, contractorId)
    return { opportunityId, contractorId, id }
  }

  it("applies a partial patch and detaches the document with null", async () => {
    const { opportunityId, contractorId } = await seedStoredPhase()
    const documentId = await seedContractDocument(contractorId)
    const id = await seedMissionPhase(opportunityId, contractorId, {
      startDate: isoDayToDate("2027-04-01"),
      endDate: isoDayToDate("2027-06-30"),
      documentId,
    })

    const result = await updateMissionPhase(id, { dailyRate: 650, documentId: null })

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedPhase(id)).toMatchObject({
      dailyRate: 650,
      documentId: null,
      label: "BDC T1",
    })
  })

  it("refuses an end date before the start date", async () => {
    const { id } = await seedStoredPhase()

    const result = await updateMissionPhase(id, { endDate: isoDayToDate("2027-01-01") })

    expect(result).toEqual({ ok: false, error: { code: "invalid_period" } })
    expect(await storedPhase(id)).toMatchObject({
      startDate: isoDayToDate("2027-01-04"),
      endDate: isoDayToDate("2027-03-31"),
    })
  })

  it("refuses a patch that makes the phase overlap a sibling", async () => {
    const { opportunityId, contractorId, id } = await seedStoredPhase()
    await seedMissionPhase(opportunityId, contractorId, {
      startDate: isoDayToDate("2027-04-01"),
      endDate: isoDayToDate("2027-06-30"),
    })

    const result = await updateMissionPhase(id, { endDate: isoDayToDate("2027-04-01") })

    expect(result).toEqual({ ok: false, error: { code: "phase_overlap" } })
  })

  it("refuses shortening a phase that would leave a report outside", async () => {
    const { opportunityId, id } = await seedStoredPhase()
    await seedActivityReport(opportunityId, id, { month: isoDayToDate("2027-03-01") })

    const result = await updateMissionPhase(id, { endDate: isoDayToDate("2027-02-28") })

    expect(result).toEqual({ ok: false, error: { code: "activity_reports_outside_period" } })
    expect(await storedPhase(id)).toMatchObject({ endDate: isoDayToDate("2027-03-31") })
  })

  it("keeps a report whose month the shortened phase still covers", async () => {
    const { opportunityId, id } = await seedStoredPhase()
    await seedActivityReport(opportunityId, id, { month: isoDayToDate("2027-03-01") })

    const result = await updateMissionPhase(id, { endDate: isoDayToDate("2027-03-02") })

    expect(result.ok).toBe(true)
  })

  it("refuses moving the phase to a contractor that does not own its document", async () => {
    const { opportunityId, contractorId } = await seedStoredPhase()
    const documentId = await seedContractDocument(contractorId)
    const id = await seedMissionPhase(opportunityId, contractorId, {
      startDate: isoDayToDate("2027-04-01"),
      endDate: isoDayToDate("2027-06-30"),
      documentId,
    })
    const initech = await seedCompany({ slug: "initech", name: "Initech" })

    const result = await updateMissionPhase(id, { contractorId: companyIdOf(initech) })

    expect(result).toEqual({ ok: false, error: { code: "document_other_contractor" } })
  })

  it("refuses a stale update", async () => {
    const { id } = await seedStoredPhase()
    const version = await storedVersion(id)
    await prisma.missionPhase.update({ where: { id }, data: { label: "BDC T1 bis" } })

    const result = await updateMissionPhase(id, { dailyRate: 650 }, version)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await storedPhase(id)).toMatchObject({ dailyRate: 600 })
  })

  it("applies an update carrying the current version, and one without version", async () => {
    const { id } = await seedStoredPhase()

    const withVersion = await updateMissionPhase(id, { dailyRate: 650 }, await storedVersion(id))
    const withoutVersion = await updateMissionPhase(id, { dailyRate: 700 })

    expect([withVersion.ok, withoutVersion.ok]).toEqual([true, true])
    expect(await storedPhase(id)).toMatchObject({ dailyRate: 700 })
  })

  it("answers not found for a missing phase", async () => {
    const { id } = await seedStoredPhase()
    await prisma.missionPhase.delete({ where: { id } })

    const result = await updateMissionPhase(id, { dailyRate: 650 })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteMissionPhase", () => {
  it("deletes a phase without reports", async () => {
    const { opportunityId, contractorId } = await seedMission()
    const id = await seedMissionPhase(opportunityId, contractorId)

    const result = await deleteMissionPhase(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.missionPhase.count()).toBe(0)
  })

  it("refuses to delete a phase that carries reports", async () => {
    const { opportunityId, contractorId } = await seedMission()
    const id = await seedMissionPhase(opportunityId, contractorId)
    await seedActivityReport(opportunityId, id)

    const result = await deleteMissionPhase(id)

    expect(result).toEqual({ ok: false, error: { code: "has_activity_reports" } })
    expect(await prisma.missionPhase.count()).toBe(1)
  })

  it("refuses deleting a phase that carries an invoice", async () => {
    const { opportunityId, contractorId } = await seedMission()
    const id = await seedMissionPhase(opportunityId, contractorId)
    await seedActivityReport(opportunityId, id)
    await seedInvoice({ opportunityId, phaseId: id, contractorId })

    const result = await deleteMissionPhase(id)

    expect(result).toEqual({ ok: false, error: { code: "has_invoices" } })
    expect(await prisma.missionPhase.count()).toBe(1)
  })

  it("answers not found for a missing phase", async () => {
    const { opportunityId, contractorId } = await seedMission()
    const id = await seedMissionPhase(opportunityId, contractorId)
    await prisma.missionPhase.delete({ where: { id } })

    const result = await deleteMissionPhase(id)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
