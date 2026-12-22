import { beforeEach, describe, expect, it } from "vitest"

import { opportunityIdSchema, workstreamIdSchema } from "@/lib/ids"
import { WORKSTREAM_DETAILS_TEMPLATE } from "@/lib/missions/workstreams"
import type { WorkstreamInput } from "@/lib/schemas/workstream"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedOpportunity,
  seedWorkstream,
  seedWorkstreamEpic,
  seedWorkstreamTask,
  storedRecordVersion,
} from "@/testing/prisma"

import { linkWorkstreams } from "./workstream-links"
import {
  createWorkstream,
  deleteWorkstream,
  replaceWorkstreamDetailsSection,
  setWorkstreamStatus,
  updateWorkstream,
} from "./workstreams"

const TODAY = new Date("2027-02-10")

function workstreamInput(overrides: Partial<WorkstreamInput> = {}): WorkstreamInput {
  return {
    title: "Refonte du moteur de recherche",
    priority: "HAUTE",
    types: ["ARCHITECTURE"],
    estimatedDays: null,
    takenOn: undefined,
    details: null,
    ...overrides,
  }
}

async function linkedTo(id: string): Promise<string[]> {
  const links = await prisma.workstreamLink.findMany({ where: { OR: [{ aId: id }, { bId: id }] } })
  return links.map((link) => (link.aId === id ? link.bId : link.aId)).toSorted()
}

const storedVersion = (id: string) =>
  storedRecordVersion(prisma.workstream.findUniqueOrThrow({ where: { id } }))

beforeEach(() => resetDatabase())

describe("createWorkstream", () => {
  it("creates a backlog workstream without details when the form leaves them empty", async () => {
    const opportunityId = await seedAcceptedOpportunity()

    const result = await createWorkstream(opportunityId, workstreamInput(), TODAY)

    const stored = await prisma.workstream.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      opportunityId,
      status: "BACKLOG",
      details: null,
      takenOn: TODAY,
    })
  })

  it("creates a workstream with the status of the form", async () => {
    const opportunityId = await seedAcceptedOpportunity()

    await createWorkstream(opportunityId, workstreamInput({ status: "EN_COURS" }), TODAY)

    expect(await prisma.workstream.findFirstOrThrow()).toMatchObject({ status: "EN_COURS" })
  })

  it("keeps provided details as is", async () => {
    const opportunityId = await seedAcceptedOpportunity()

    await createWorkstream(
      opportunityId,
      workstreamInput({ details: "# Mon plan\n\nTexte" }),
      TODAY,
    )

    expect(await prisma.workstream.findFirstOrThrow()).toMatchObject({
      details: "# Mon plan\n\nTexte",
    })
  })

  it("links the new workstream to the ones chosen, in the same mission only", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const linked = await seedWorkstream(opportunityId, { title: "Migration" })
    const elsewhere = await seedWorkstream(await seedAcceptedOpportunity(), { title: "Audit" })

    const result = await createWorkstream(opportunityId, workstreamInput(), TODAY, {
      added: [linked, elsewhere],
      removed: [],
    })

    if (!result.ok) throw new Error("creation failed")
    expect(await linkedTo(result.value.id)).toEqual([linked])
  })

  it("refuses a workstream on a non accepted opportunity", async () => {
    const opportunityId = await seedOpportunity()

    const result = await createWorkstream(opportunityId, workstreamInput(), TODAY)

    expect(result).toEqual({ ok: false, error: { code: "opportunity_not_accepted" } })
    expect(await prisma.workstream.count()).toBe(0)
  })

  it("refuses a workstream on an unknown opportunity", async () => {
    const result = await createWorkstream(
      opportunityIdSchema.parse("missing-opportunity"),
      workstreamInput(),
      TODAY,
    )

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("updateWorkstream", () => {
  it("merges the patch, leaves absent fields and clears null ones", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const id = await seedWorkstream(opportunityId, { estimatedDays: 3, details: "# Titre\n" })

    const result = await updateWorkstream(id, { title: "Nouveau titre", estimatedDays: null })

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.workstream.findUniqueOrThrow({ where: { id } })).toMatchObject({
      title: "Nouveau titre",
      estimatedDays: null,
      priority: "HAUTE",
      details: "# Titre\n",
    })
  })

  it("writes only the links the form changed", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const id = await seedWorkstream(opportunityId)
    const dropped = await seedWorkstream(opportunityId, { title: "Migration" })
    const byAgent = await seedWorkstream(opportunityId, { title: "Supervision" })
    const added = await seedWorkstream(opportunityId, { title: "Formation" })
    await linkWorkstreams(id, dropped)
    await linkWorkstreams(id, byAgent)

    await updateWorkstream(id, { title: "Autre" }, undefined, {
      added: [added, byAgent],
      removed: [dropped],
    })

    expect(await linkedTo(id)).toEqual([byAgent, added].toSorted())
  })

  it("accepts the current version", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())

    const result = await updateWorkstream(id, { title: "Autre" }, await storedVersion(id))

    expect(result).toEqual({ ok: true, value: { id } })
  })

  it("refuses a stale update", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    const version = await storedVersion(id)
    await updateWorkstream(id, { title: "Premier" })

    const result = await updateWorkstream(id, { title: "Second" }, version)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await prisma.workstream.findUniqueOrThrow({ where: { id } })).toMatchObject({
      title: "Premier",
    })
  })

  it("reports a missing workstream", async () => {
    const result = await updateWorkstream(workstreamIdSchema.parse("missing"), { title: "X" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("setWorkstreamStatus", () => {
  it("changes the status alone", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    await seedWorkstreamTask(id, { label: "Ticket 1" })

    const result = await setWorkstreamStatus(id, "FAIT")

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstream.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "FAIT",
    })
    expect(await prisma.workstreamTask.count({ where: { workstreamId: id } })).toBe(1)
  })

  it("reports a missing workstream", async () => {
    const result = await setWorkstreamStatus(workstreamIdSchema.parse("missing"), "FAIT")

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("replaceWorkstreamDetailsSection", () => {
  it("replaces a section of a workstream created with the details template", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const created = await createWorkstream(
      opportunityId,
      workstreamInput({ details: WORKSTREAM_DETAILS_TEMPLATE }),
      TODAY,
    )
    if (!created.ok) throw new Error("creation failed")

    const result = await replaceWorkstreamDetailsSection(created.value.id, {
      heading: "🎯 Contexte",
      content: "Migrer la recherche vers un index dédié.",
    })

    expect(result).toEqual({ ok: true, value: true })
    const stored = await prisma.workstream.findUniqueOrThrow({ where: { id: created.value.id } })
    expect(stored.details).toContain("Migrer la recherche vers un index dédié.")
  })

  it("reports a section that does not exist", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity(), {
      details: WORKSTREAM_DETAILS_TEMPLATE,
    })

    const result = await replaceWorkstreamDetailsSection(id, { heading: "Absent", content: "x" })

    expect(result).toEqual({
      ok: false,
      error: { code: "section_not_found", headings: ["🎯 Contexte"] },
    })
  })

  it("reports a workstream without details", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity(), { details: null })

    const result = await replaceWorkstreamDetailsSection(id, {
      heading: "Contexte",
      content: "x",
    })

    expect(result).toEqual({ ok: false, error: { code: "no_details" } })
  })
})

describe("deleteWorkstream", () => {
  it("deletes the workstream with its epics and tasks", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    const epicId = await seedWorkstreamEpic(id)
    await seedWorkstreamTask(id, { epicId, label: "Indexer" })

    const result = await deleteWorkstream(id)

    expect(result).toEqual({ ok: true, value: { linkedWorkstreamIds: [] } })
    expect(await prisma.workstream.count()).toBe(0)
    expect(await prisma.workstreamEpic.count()).toBe(0)
    expect(await prisma.workstreamTask.count()).toBe(0)
  })

  it("returns the linked workstreams that lose their link", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const first = await seedWorkstream(opportunityId)
    const second = await seedWorkstream(opportunityId, { title: "Migration" })
    await linkWorkstreams(first, second)

    const result = await deleteWorkstream(first)

    expect(result).toEqual({ ok: true, value: { linkedWorkstreamIds: [second] } })
    expect(await prisma.workstreamLink.count()).toBe(0)
  })

  it("reports a missing workstream", async () => {
    const result = await deleteWorkstream(workstreamIdSchema.parse("missing"))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
