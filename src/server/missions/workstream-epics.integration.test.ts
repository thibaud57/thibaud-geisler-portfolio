import { beforeEach, describe, expect, it } from "vitest"

import { workstreamEpicIdSchema, workstreamIdSchema } from "@/lib/ids"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedWorkstream,
  seedWorkstreamEpic,
  seedWorkstreamTask,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import { addEpic, deleteEpic, renameEpic } from "./workstream-epics"

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("addEpic", () => {
  it("creates an epic before its first task", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())

    const result = await addEpic(workstreamId, { name: "Mesure" })

    const stored = await prisma.workstreamEpic.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({ workstreamId, name: "Mesure" })
  })

  it("refuses a name already used in the workstream, not in another one", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const workstreamId = await seedWorkstream(opportunityId)
    const other = await seedWorkstream(opportunityId, { title: "Migration des index" })
    await seedWorkstreamEpic(workstreamId, { name: "Mesure" })

    const taken = await addEpic(workstreamId, { name: "Mesure" })
    const elsewhere = await addEpic(other, { name: "Mesure" })

    expect(taken).toEqual({ ok: false, error: { code: "name_taken" } })
    expect(elsewhere.ok).toBe(true)
  })

  it("refuses an epic on a missing workstream", async () => {
    const result = await addEpic(workstreamIdSchema.parse("missing"), { name: "Mesure" })

    expect(result).toEqual({ ok: false, error: { code: "workstream_not_found" } })
  })
})

describe("renameEpic", () => {
  it("renames an epic and refuses the name of its neighbour", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
    const id = await seedWorkstreamEpic(workstreamId, { name: "Mesure" })
    await seedWorkstreamEpic(workstreamId, { name: "Garde-fous" })

    const taken = await renameEpic(id, { name: "Garde-fous" })
    const renamed = await renameEpic(id, { name: "Mesure du modèle" })

    expect(taken).toEqual({ ok: false, error: { code: "name_taken" } })
    expect(renamed).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamEpic.findUniqueOrThrow({ where: { id } })).toMatchObject({
      name: "Mesure du modèle",
    })
  })

  it("refuses a missing epic", async () => {
    const result = await renameEpic(workstreamEpicIdSchema.parse("missing"), { name: "Mesure" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteEpic", () => {
  it("keeps the tasks of the epic in the workstream, without an epic", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
    const id = await seedWorkstreamEpic(workstreamId)
    await seedWorkstreamTask(workstreamId, { epicId: id, label: "Indexer" })

    const result = await deleteEpic(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamEpic.count()).toBe(0)
    expect(await prisma.workstreamTask.findFirstOrThrow()).toMatchObject({
      workstreamId,
      epicId: null,
      label: "Indexer",
    })
  })

  it("refuses a missing epic", async () => {
    const result = await deleteEpic(workstreamEpicIdSchema.parse("missing"))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
