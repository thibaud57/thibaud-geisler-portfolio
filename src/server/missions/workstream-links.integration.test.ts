import { beforeEach, describe, expect, it } from "vitest"

import { workstreamIdSchema } from "@/lib/ids"
import { prisma, resetDatabase, seedAcceptedOpportunity, seedWorkstream } from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import { linkWorkstreams, unlinkWorkstreams } from "./workstream-links"

async function seedMission() {
  const opportunityId = await seedAcceptedOpportunity()
  const first = await seedWorkstream(opportunityId, { title: "Refonte de la recherche" })
  const second = await seedWorkstream(opportunityId, { title: "Migration des index" })
  const other = await seedWorkstream(await seedAcceptedOpportunity(), { title: "Audit Globex" })
  return { first, second, other }
}

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("linkWorkstreams", () => {
  it("links two workstreams of a mission, readable from both sides", async () => {
    const { first, second } = await seedMission()

    const result = await linkWorkstreams(first, second)

    expect(result).toEqual({ ok: true, value: true })
    const sides = await Promise.all(
      [first, second].map((id) =>
        prisma.workstreamLink.count({ where: { OR: [{ aId: id }, { bId: id }] } }),
      ),
    )
    expect(sides).toEqual([1, 1])
  })

  it("stores the pair in code-point order whatever the argument order", async () => {
    const { first, second } = await seedMission()
    const [low, high] = first < second ? [first, second] : [second, first]

    await linkWorkstreams(high, low)

    expect(await prisma.workstreamLink.findFirstOrThrow()).toMatchObject({ aId: low, bId: high })
  })

  it("refuses the inverted pair of an existing link", async () => {
    const { first, second } = await seedMission()
    await linkWorkstreams(first, second)

    const result = await linkWorkstreams(second, first)

    expect(result).toEqual({ ok: false, error: { code: "already_linked" } })
    expect(await prisma.workstreamLink.count()).toBe(1)
  })

  it("refuses the same pair twice", async () => {
    const { first, second } = await seedMission()
    await linkWorkstreams(first, second)

    const result = await linkWorkstreams(first, second)

    expect(result).toEqual({ ok: false, error: { code: "already_linked" } })
  })

  it("refuses a workstream linked to itself, even a missing one", async () => {
    const missing = workstreamIdSchema.parse("missing")

    const result = await linkWorkstreams(missing, missing)

    expect(result).toEqual({ ok: false, error: { code: "self_link" } })
  })

  it("refuses a link between two missions", async () => {
    const { first, other } = await seedMission()

    const result = await linkWorkstreams(first, other)

    expect(result).toEqual({ ok: false, error: { code: "link_other_mission" } })
    expect(await prisma.workstreamLink.count()).toBe(0)
  })

  it.each(["first", "second"] as const)(
    "refuses a missing workstream as the %s side",
    async (side) => {
      const { first } = await seedMission()
      const missing = workstreamIdSchema.parse("missing")

      const result =
        side === "first"
          ? await linkWorkstreams(missing, first)
          : await linkWorkstreams(first, missing)

      expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    },
  )

  it("removes the link with one of its workstreams", async () => {
    const { first, second } = await seedMission()
    await linkWorkstreams(first, second)

    await prisma.workstream.delete({ where: { id: first } })

    expect(await prisma.workstreamLink.count()).toBe(0)
    expect(await prisma.workstream.count({ where: { id: second } })).toBe(1)
  })
})

describe("unlinkWorkstreams", () => {
  it("unlinks whatever the argument order", async () => {
    const { first, second } = await seedMission()
    await linkWorkstreams(first, second)

    const result = await unlinkWorkstreams(second, first)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamLink.count()).toBe(0)
  })

  it("refuses an unknown link", async () => {
    const { first, second } = await seedMission()

    const result = await unlinkWorkstreams(first, second)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
