import { beforeEach, describe, expect, it } from "vitest"

import { workstreamIdSchema, workstreamNoteIdSchema } from "@/lib/ids"
import { prisma, resetDatabase, seedAcceptedOpportunity, seedWorkstream } from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import { addNote, deleteNote, updateNote } from "./workstream-notes"

const today = new Date("2027-01-11")

async function seedNote() {
  const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
  const result = await addNote(
    workstreamId,
    { text: "Revue d'architecture avec Globex", date: new Date("2027-01-08") },
    today,
  )
  if (!result.ok) throw new Error("note seed failed")
  return { workstreamId, id: result.value.id }
}

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("addNote", () => {
  it("adds a note dated today by default", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())

    const result = await addNote(
      workstreamId,
      { text: "Point d'avancement", date: undefined },
      today,
    )

    const stored = await prisma.workstreamNote.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({ workstreamId, text: "Point d'avancement", date: today })
  })

  it("adds a dated note, future dates included", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())

    await addNote(workstreamId, { text: "Mise en production", date: new Date("2027-02-01") }, today)

    expect((await prisma.workstreamNote.findFirstOrThrow()).date).toEqual(new Date("2027-02-01"))
  })

  it("refuses a note on a missing workstream", async () => {
    const result = await addNote(
      workstreamIdSchema.parse("missing"),
      { text: "Point", date: undefined },
      today,
    )

    expect(result).toEqual({ ok: false, error: { code: "workstream_not_found" } })
  })
})

describe("updateNote", () => {
  it("leaves absent fields unchanged", async () => {
    const { id } = await seedNote()

    const result = await updateNote(id, { text: "Revue d'architecture" })

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamNote.findUniqueOrThrow({ where: { id } })).toMatchObject({
      text: "Revue d'architecture",
      date: new Date("2027-01-08"),
    })
  })

  it("refuses a missing note", async () => {
    const result = await updateNote(workstreamNoteIdSchema.parse("missing"), { text: "Autre" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteNote", () => {
  it("deletes a note", async () => {
    const { id } = await seedNote()

    const result = await deleteNote(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamNote.count()).toBe(0)
  })

  it("refuses a missing note", async () => {
    const result = await deleteNote(workstreamNoteIdSchema.parse("missing"))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
