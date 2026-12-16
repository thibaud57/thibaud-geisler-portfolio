import { beforeEach, describe, expect, it } from "vitest"

import { checkViolation } from "@/testing/matchers"
import { prisma, resetDatabase, seedAcceptedOpportunity, seedWorkstream } from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

async function seedMission() {
  const opportunityId = await seedAcceptedOpportunity()
  return { opportunityId, workstreamId: await seedWorkstream(opportunityId) }
}

describe("workstream constraints", () => {
  it("rejects a workstream without type", async () => {
    const opportunityId = await seedAcceptedOpportunity()

    const creation = seedWorkstream(opportunityId, { types: [] })

    await expect(creation).rejects.toMatchObject(checkViolation("Workstream_types_check"))
  })

  it("rejects a non half-day estimate", async () => {
    const opportunityId = await seedAcceptedOpportunity()

    await expect(seedWorkstream(opportunityId, { estimatedDays: 2.3 })).rejects.toMatchObject(
      checkViolation("Workstream_estimatedDays_check"),
    )
    await expect(seedWorkstream(opportunityId, { estimatedDays: 2.5 })).resolves.toBeTruthy()
  })

  it("rejects a deliverable with both a url and a reference", async () => {
    const { workstreamId } = await seedMission()

    const creation = prisma.workstreamDeliverable.create({
      data: {
        workstreamId,
        label: "Note d'architecture",
        statusChangedOn: new Date("2027-01-04"),
        url: "https://docs.example.com/architecture",
        reference: "DOC-12",
      },
    })

    await expect(creation).rejects.toMatchObject(
      checkViolation("WorkstreamDeliverable_location_check"),
    )
  })

  it("rejects a resolution on an open point", async () => {
    const { workstreamId } = await seedMission()

    const creation = prisma.workstreamOpenPoint.create({
      data: {
        workstreamId,
        text: "Quel volume d'index ?",
        openedOn: new Date("2027-01-05"),
        resolution: "Environ 2 To",
      },
    })

    await expect(creation).rejects.toMatchObject(
      checkViolation("WorkstreamOpenPoint_resolution_check"),
    )
  })

  it("rejects a link whose ids are not ordered", async () => {
    const { opportunityId, workstreamId } = await seedMission()
    const other = await seedWorkstream(opportunityId, { title: "Migration des index" })
    const [low, high] = workstreamId < other ? [workstreamId, other] : [other, workstreamId]

    const creation = prisma.workstreamLink.create({ data: { aId: high, bId: low } })

    await expect(creation).rejects.toMatchObject(checkViolation("WorkstreamLink_order_check"))
    await expect(
      prisma.workstreamLink.create({ data: { aId: low, bId: high } }),
    ).resolves.toBeTruthy()
  })
})
