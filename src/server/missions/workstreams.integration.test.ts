import { DeleteObjectCommand } from "@aws-sdk/client-s3"
import { setTimeout as sleep } from "node:timers/promises"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import { opportunityIdSchema, workstreamIdSchema } from "@/lib/ids"
import { logger } from "@/lib/logger"
import { WORKSTREAM_DETAILS_TEMPLATE } from "@/lib/missions/workstreams"
import { adminR2 } from "@/lib/r2"
import type { WorkstreamInput } from "@/lib/schemas/workstream"
import { lockRow } from "@/server/record-version"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedOpportunity,
  seedWorkstream,
  seedWorkstreamDeliverable,
  storedRecordVersion,
} from "@/testing/prisma"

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

const storedVersion = (id: string) =>
  storedRecordVersion(prisma.workstream.findUniqueOrThrow({ where: { id } }))

const deletedKeys = () =>
  vi
    .mocked(adminR2.send)
    .mock.calls.flatMap(([command]) =>
      command instanceof DeleteObjectCommand ? [command.input.Key] : [],
    )

beforeEach(async () => {
  await resetDatabase()
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
  vi.mocked(logger.warn).mockReset()
})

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
    await prisma.workstreamTask.create({ data: { workstreamId: id, label: "Ticket 1" } })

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
    expect(stored.details).toContain("# 🔗 Ressources")
  })

  it("reports a section that does not exist", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity(), {
      details: WORKSTREAM_DETAILS_TEMPLATE,
    })

    const result = await replaceWorkstreamDetailsSection(id, { heading: "Absent", content: "x" })

    expect(result).toEqual({
      ok: false,
      error: { code: "section_not_found", headings: ["🎯 Contexte", "🔗 Ressources"] },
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
  it("deletes the workstream with its items and file objects", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    await prisma.workstreamTask.create({ data: { workstreamId: id, label: "Ticket 1" } })
    await prisma.workstreamDeliverable.createMany({
      data: [
        {
          workstreamId: id,
          label: "Spec",
          statusChangedOn: TODAY,
          fileKey: "freelance/missions/livrables/a.pdf",
          fileName: "a.pdf",
          size: 10,
        },
        { workstreamId: id, label: "Lien", statusChangedOn: TODAY, url: "https://example.com" },
      ],
    })

    const result = await deleteWorkstream(id)

    expect(result).toEqual({
      ok: true,
      value: { linkedWorkstreamIds: [], removedFiles: ["freelance/missions/livrables/a.pdf"] },
    })
    expect(await prisma.workstream.count()).toBe(0)
    expect(await prisma.workstreamTask.count()).toBe(0)
    expect(await prisma.workstreamDeliverable.count()).toBe(0)
    expect(deletedKeys()).toEqual(["freelance/missions/livrables/a.pdf"])
  })

  it("returns the linked workstreams that lose their link", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const first = await seedWorkstream(opportunityId)
    const second = await seedWorkstream(opportunityId, { title: "Migration" })
    const pair = first < second ? { aId: first, bId: second } : { aId: second, bId: first }
    await prisma.workstreamLink.create({ data: pair })

    const result = await deleteWorkstream(first)

    expect(result).toEqual({
      ok: true,
      value: { linkedWorkstreamIds: [second], removedFiles: [] },
    })
    expect(await prisma.workstreamLink.count()).toBe(0)
  })

  it("keeps the deletion and logs an orphan file when the object removal fails", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    await seedWorkstreamDeliverable(id, {
      label: "Spec",
      statusChangedOn: TODAY,
      fileKey: "freelance/missions/livrables/b.pdf",
      fileName: "b.pdf",
      size: 10,
    })
    vi.mocked(adminR2.send).mockRejectedValue(new Error("r2 down"))

    const result = await deleteWorkstream(id)

    expect(result).toEqual({
      ok: true,
      value: { linkedWorkstreamIds: [], removedFiles: ["freelance/missions/livrables/b.pdf"] },
    })
    expect(await prisma.workstream.count()).toBe(0)
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "workstream_deliverable:orphan_file",
        key: "freelance/missions/livrables/b.pdf",
      }),
    )
  })

  it("discards the object of a file attached while the deletion waits for the deliverable", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    const deliverableId = await seedWorkstreamDeliverable(id, {
      label: "Spec",
      statusChangedOn: TODAY,
    })
    const attachedKey = "freelance/missions/livrables/n2.pdf"

    // Un dépôt tient le verrou du livrable : la suppression doit l'attendre puis lire sa clé.
    const attach = prisma.$transaction(async (tx) => {
      await lockRow(tx, "WorkstreamDeliverable", deliverableId)
      const deletion = deleteWorkstream(id)
      await sleep(200)
      await tx.workstreamDeliverable.update({
        where: { id: deliverableId },
        data: {
          fileKey: attachedKey,
          fileName: "n2.pdf",
          size: 10,
        },
      })
      // Enveloppée : l'attendre ici bloquerait sur le verrou que cette transaction tient.
      return { deletion }
    })

    expect(await (await attach).deletion).toEqual({
      ok: true,
      value: { linkedWorkstreamIds: [], removedFiles: [attachedKey] },
    })
    expect(deletedKeys()).toEqual([attachedKey])
  })

  it("reports a missing workstream", async () => {
    const result = await deleteWorkstream(workstreamIdSchema.parse("missing"))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect(adminR2.send).not.toHaveBeenCalled()
  })
})
