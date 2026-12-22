import { beforeEach, describe, expect, it } from "vitest"

import { workstreamIdSchema, workstreamOpenPointIdSchema } from "@/lib/ids"
import { prisma, resetDatabase, seedAcceptedOpportunity, seedWorkstream } from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import {
  addOpenPoint,
  deleteOpenPoint,
  reopenOpenPoint,
  resolveOpenPoint,
  updateOpenPoint,
} from "./workstream-open-points"

const today = new Date("2027-01-11")

async function seedOpenPoint() {
  const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
  const result = await addOpenPoint(
    workstreamId,
    { text: "Accès à la préproduction", openedOn: new Date("2027-01-06") },
    today,
  )
  if (!result.ok) throw new Error("open point seed failed")
  return { workstreamId, id: result.value.id }
}

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("addOpenPoint", () => {
  it("opens a point on the given day", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())

    const result = await addOpenPoint(
      workstreamId,
      { text: "Accès à la préproduction", openedOn: new Date("2027-01-06") },
      today,
    )

    const stored = await prisma.workstreamOpenPoint.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      workstreamId,
      text: "Accès à la préproduction",
      openedOn: new Date("2027-01-06"),
      resolvedOn: null,
      resolution: null,
    })
  })

  it("opens a point today by default", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())

    await addOpenPoint(workstreamId, { text: "Accès", openedOn: undefined }, today)

    expect((await prisma.workstreamOpenPoint.findFirstOrThrow()).openedOn).toEqual(today)
  })

  it("refuses a point opened in the future", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())

    const result = await addOpenPoint(
      workstreamId,
      { text: "Accès", openedOn: new Date("2027-01-12") },
      today,
    )

    expect(result).toEqual({ ok: false, error: { code: "opened_in_future" } })
    expect(await prisma.workstreamOpenPoint.count()).toBe(0)
  })

  it("refuses a point on a missing workstream", async () => {
    const result = await addOpenPoint(
      workstreamIdSchema.parse("missing"),
      { text: "Accès", openedOn: undefined },
      today,
    )

    expect(result).toEqual({ ok: false, error: { code: "workstream_not_found" } })
  })
})

describe("updateOpenPoint", () => {
  it("leaves absent fields unchanged", async () => {
    const { id } = await seedOpenPoint()

    const result = await updateOpenPoint(id, { text: "Accès à la recette" }, today)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })).toMatchObject({
      text: "Accès à la recette",
      openedOn: new Date("2027-01-06"),
    })
  })

  it("moves the opening day", async () => {
    const { id } = await seedOpenPoint()

    await updateOpenPoint(id, { openedOn: new Date("2027-01-04") }, today)

    expect(
      (await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })).openedOn,
    ).toEqual(new Date("2027-01-04"))
  })

  it("rewrites the resolution of a resolved point without moving its day", async () => {
    const { id } = await seedOpenPoint()
    await resolveOpenPoint(id, { resolution: null }, new Date("2027-01-10"))

    await updateOpenPoint(id, { resolution: "Accès ouvert par Globex" }, today)

    expect(await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })).toMatchObject({
      resolvedOn: new Date("2027-01-10"),
      resolution: "Accès ouvert par Globex",
    })
  })

  it("refuses an opening day in the future", async () => {
    const { id } = await seedOpenPoint()

    const result = await updateOpenPoint(id, { openedOn: new Date("2027-01-12") }, today)

    expect(result).toEqual({ ok: false, error: { code: "opened_in_future" } })
    expect(
      (await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })).openedOn,
    ).toEqual(new Date("2027-01-06"))
  })

  it("refuses a missing point", async () => {
    const result = await updateOpenPoint(
      workstreamOpenPointIdSchema.parse("missing"),
      { text: "Autre" },
      today,
    )

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("resolveOpenPoint and reopenOpenPoint", () => {
  it("resolves a point with its resolution, then reopens it", async () => {
    const { id } = await seedOpenPoint()

    const resolved = await resolveOpenPoint(
      id,
      { resolution: "Accès ouvert par l'équipe infra de Globex" },
      today,
    )
    const afterResolve = await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })
    const reopened = await reopenOpenPoint(id)
    const afterReopen = await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })

    expect([resolved, reopened]).toEqual([
      { ok: true, value: true },
      { ok: true, value: true },
    ])
    expect(afterResolve).toMatchObject({
      resolvedOn: new Date("2027-01-11"),
      resolution: "Accès ouvert par l'équipe infra de Globex",
    })
    expect(afterReopen).toMatchObject({ resolvedOn: null, resolution: null })
  })

  it("resolves a point without a resolution", async () => {
    const { id } = await seedOpenPoint()

    await resolveOpenPoint(id, { resolution: null }, today)

    expect(await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })).toMatchObject({
      resolvedOn: today,
      resolution: null,
    })
  })

  it("overwrites the resolution of an already resolved point", async () => {
    const { id } = await seedOpenPoint()
    await resolveOpenPoint(id, { resolution: "Premier retour" }, new Date("2027-01-10"))

    await resolveOpenPoint(id, { resolution: "Retour définitif" }, today)

    expect(await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })).toMatchObject({
      resolvedOn: today,
      resolution: "Retour définitif",
    })
  })

  it("keeps the resolution of an already resolved point when none is given", async () => {
    const { id } = await seedOpenPoint()
    await resolveOpenPoint(id, { resolution: "Premier retour" }, today)

    await resolveOpenPoint(id, {}, today)

    expect((await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })).resolution).toBe(
      "Premier retour",
    )
  })

  it("refuses a missing point", async () => {
    const missing = workstreamOpenPointIdSchema.parse("missing")

    const resolved = await resolveOpenPoint(missing, { resolution: null }, today)
    const reopened = await reopenOpenPoint(missing)

    expect([resolved, reopened]).toEqual([
      { ok: false, error: { code: "not_found" } },
      { ok: false, error: { code: "not_found" } },
    ])
  })
})

describe("deleteOpenPoint", () => {
  it("deletes a point", async () => {
    const { id } = await seedOpenPoint()

    const result = await deleteOpenPoint(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamOpenPoint.count()).toBe(0)
  })

  it("refuses a missing point", async () => {
    const result = await deleteOpenPoint(workstreamOpenPointIdSchema.parse("missing"))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
