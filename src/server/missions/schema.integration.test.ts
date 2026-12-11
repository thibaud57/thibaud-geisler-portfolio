import { beforeEach, describe, expect, it } from "vitest"

import { checkViolation } from "@/testing/matchers"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedCompany,
  seedContractDocument,
  seedMissionPhase,
  companyIdOf,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

async function seedMission() {
  const contractor = companyIdOf(await seedCompany({ slug: "globex", name: "Globex" }))
  const opportunityId = await seedAcceptedOpportunity()
  return { contractor, opportunityId }
}

describe("mission phase and activity report constraints", () => {
  it("rejects a phase whose end precedes its start", async () => {
    const { contractor, opportunityId } = await seedMission()

    const creation = seedMissionPhase(opportunityId, contractor, {
      startDate: new Date("2027-03-31"),
      endDate: new Date("2027-01-04"),
    })

    await expect(creation).rejects.toMatchObject(checkViolation("MissionPhase_period_check"))
  })

  it("rejects a non half-day sold or worked days value", async () => {
    const { contractor, opportunityId } = await seedMission()
    const phaseId = await seedMissionPhase(opportunityId, contractor)

    await expect(
      seedMissionPhase(opportunityId, contractor, { soldDays: 60.3 }),
    ).rejects.toMatchObject(checkViolation("MissionPhase_soldDays_check"))
    await expect(
      seedActivityReport(opportunityId, phaseId, { workedDays: 19.3 }),
    ).rejects.toMatchObject(checkViolation("ActivityReport_workedDays_check"))
  })

  it("accepts half days and a draft report at zero days", async () => {
    const { contractor, opportunityId } = await seedMission()
    const phaseId = await seedMissionPhase(opportunityId, contractor, { soldDays: 60.5 })

    const half = await seedActivityReport(opportunityId, phaseId, { workedDays: 19.5 })
    const draft = await seedActivityReport(opportunityId, phaseId, {
      month: new Date("2027-02-01"),
      workedDays: 0,
    })

    const stored = await prisma.activityReport.findMany({
      where: { id: { in: [half, draft] } },
      orderBy: { month: "asc" },
    })
    expect(stored.map(({ workedDays }) => workedDays)).toEqual([19.5, 0])
  })

  it("rejects a non positive daily rate", async () => {
    const { contractor, opportunityId } = await seedMission()

    const creation = seedMissionPhase(opportunityId, contractor, { dailyRate: 0 })

    await expect(creation).rejects.toMatchObject(checkViolation("MissionPhase_dailyRate_check"))
  })

  it("rejects an empty file size", async () => {
    const { contractor } = await seedMission()

    const creation = seedContractDocument(contractor, {
      kind: "BON_DE_COMMANDE",
      fileKey: "contracts/bdc.pdf",
      fileName: "bdc.pdf",
      contentType: "application/pdf",
      size: 0,
    })

    await expect(creation).rejects.toMatchObject(checkViolation("ContractDocument_size_check"))
  })
})
