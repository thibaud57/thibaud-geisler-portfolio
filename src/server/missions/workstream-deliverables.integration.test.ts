import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"
import { setTimeout as sleep } from "node:timers/promises"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import type { Prisma } from "@/generated/prisma/client"
import type { WorkstreamDeliverableId } from "@/lib/ids"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { logger } from "@/lib/logger"
import { adminR2 } from "@/lib/r2"
import type { DeliverableInput } from "@/lib/schemas/workstream-items"
import { lockRow } from "@/server/record-version"
import { ooxmlOf, textBytes } from "@/testing/files"
import { objectMatch } from "@/testing/matchers"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedWorkstream,
  seedWorkstreamDeliverable,
} from "@/testing/prisma"

import {
  addDeliverable,
  advanceDeliverable,
  attachDeliverableFile,
  deleteDeliverable,
  detachDeliverableFile,
  updateDeliverable,
} from "./workstream-deliverables"

const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
const today = new Date("2027-01-15")
const earlier = new Date("2027-01-04")

function deliverableInput(overrides: Partial<DeliverableInput> = {}): DeliverableInput {
  return { label: "Dossier d'architecture", group: null, location: { kind: "none" }, ...overrides }
}

const pptx = (name = "plan.pptx", size = 1024) =>
  new File([size === 0 ? new Uint8Array(0) : ooxmlOf("pptx", size)], name)

const objectKeys = (kind: typeof PutObjectCommand | typeof DeleteObjectCommand) =>
  vi
    .mocked(adminR2.send)
    .mock.calls.flatMap(([command]) => (command instanceof kind ? [command.input.Key] : []))

const uploadedKeys = () => objectKeys(PutObjectCommand)

const deletedKeys = () => objectKeys(DeleteObjectCommand)

const NO_FILE = { fileKey: null, fileName: null, contentType: null, size: null }

async function seedDeliverable(
  data: Partial<Prisma.WorkstreamDeliverableUncheckedCreateInput> = {},
) {
  const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
  return { workstreamId, id: await seedWorkstreamDeliverable(workstreamId, data) }
}

const storedFile = (id: WorkstreamDeliverableId) => ({
  fileKey: `freelance/missions/livrables/ws/${id}.pdf`,
  fileName: "old.pdf",
  contentType: "application/pdf",
  size: 10,
})

const stored = (id: string) => prisma.workstreamDeliverable.findUniqueOrThrow({ where: { id } })

beforeEach(async () => {
  await resetDatabase()
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
  vi.mocked(logger.warn).mockReset()
})

describe("addDeliverable", () => {
  it("adds a planned deliverable stamped with the day", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())

    const result = await addDeliverable(workstreamId, deliverableInput({ group: "Docs" }), today)

    const row = await prisma.workstreamDeliverable.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: row.id } })
    expect(row).toMatchObject({
      workstreamId,
      label: "Dossier d'architecture",
      group: "Docs",
      status: "PREVU",
      statusChangedOn: today,
      url: null,
      reference: null,
      ...NO_FILE,
    })
  })

  it("adds a deliverable located by a url", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())

    await addDeliverable(
      workstreamId,
      deliverableInput({ location: { kind: "url", url: "https://docs.example.com/plan" } }),
      today,
    )

    expect(await prisma.workstreamDeliverable.findFirstOrThrow()).toMatchObject({
      url: "https://docs.example.com/plan",
      reference: null,
    })
  })

  it("answers workstream_not_found for a vanished workstream", async () => {
    const { workstreamId } = await seedDeliverable()
    await prisma.workstream.delete({ where: { id: workstreamId } })

    const result = await addDeliverable(workstreamId, deliverableInput(), today)

    expect(result).toEqual({ ok: false, error: { code: "workstream_not_found" } })
  })
})

describe("advanceDeliverable", () => {
  it("advances a planned deliverable and stamps the day", async () => {
    const { id } = await seedDeliverable()

    const first = await advanceDeliverable(id, today)
    const second = await advanceDeliverable(id, new Date("2027-02-01"))

    expect(first).toEqual({ ok: true, value: { status: "EN_COURS" } })
    expect(second).toEqual({ ok: true, value: { status: "FAIT" } })
    expect(await stored(id)).toMatchObject({
      status: "FAIT",
      statusChangedOn: new Date("2027-02-01"),
    })
  })

  it("keeps the day of a deliverable that is already done", async () => {
    const { id } = await seedDeliverable({ status: "FAIT" })

    const result = await advanceDeliverable(id, today)

    expect(result).toEqual({ ok: true, value: { status: "FAIT" } })
    expect((await stored(id)).statusChangedOn).toEqual(earlier)
  })

  it("answers not_found for a vanished deliverable", async () => {
    const { id } = await seedDeliverable()
    await prisma.workstreamDeliverable.delete({ where: { id } })

    const result = await advanceDeliverable(id, today)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("updateDeliverable", () => {
  it("stamps the day only when the status changes", async () => {
    const { id } = await seedDeliverable({ status: "EN_COURS" })

    await updateDeliverable(id, { label: "Dossier v2", status: "EN_COURS" }, today)
    const unchanged = await stored(id)
    await updateDeliverable(id, { status: "EN_PAUSE" }, today)

    expect(unchanged).toMatchObject({ label: "Dossier v2", statusChangedOn: earlier })
    expect(await stored(id)).toMatchObject({ status: "EN_PAUSE", statusChangedOn: today })
  })

  it("deletes the file when a reference is set", async () => {
    const created = await seedDeliverable()
    const file = storedFile(created.id)
    await prisma.workstreamDeliverable.update({ where: { id: created.id }, data: file })

    const result = await updateDeliverable(
      created.id,
      { location: { kind: "reference", reference: "SharePoint/Archi/v2" } },
      today,
    )

    expect(result).toEqual({ ok: true, value: true })
    expect(await stored(created.id)).toMatchObject({
      reference: "SharePoint/Archi/v2",
      url: null,
      ...NO_FILE,
    })
    expect(deletedKeys()).toEqual([file.fileKey])
  })

  it("replaces a reference by a url and clears the reference", async () => {
    const { id } = await seedDeliverable({ reference: "SharePoint/Archi/v2" })

    await updateDeliverable(
      id,
      { location: { kind: "url", url: "https://docs.example.com/plan" } },
      today,
    )

    expect(await stored(id)).toMatchObject({
      url: "https://docs.example.com/plan",
      reference: null,
    })
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("clears the location and the file when none is sent", async () => {
    const created = await seedDeliverable()
    const file = storedFile(created.id)
    await prisma.workstreamDeliverable.update({ where: { id: created.id }, data: file })

    await updateDeliverable(created.id, { location: { kind: "none" } }, today)

    expect(await stored(created.id)).toMatchObject({ url: null, reference: null, ...NO_FILE })
    expect(deletedKeys()).toEqual([file.fileKey])
  })

  it("keeps the location and the file when no location is sent", async () => {
    const created = await seedDeliverable()
    const file = storedFile(created.id)
    await prisma.workstreamDeliverable.update({ where: { id: created.id }, data: file })

    await updateDeliverable(created.id, { label: "Dossier v2" }, today)

    expect(await stored(created.id)).toMatchObject(file)
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("answers not_found for a vanished deliverable", async () => {
    const { id } = await seedDeliverable()
    await prisma.workstreamDeliverable.delete({ where: { id } })

    const result = await updateDeliverable(id, { label: "Dossier v2" }, today)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("attachDeliverableFile", () => {
  it("attaches a pptx and clears the url", async () => {
    const { workstreamId, id } = await seedDeliverable({ url: "https://docs.example.com/plan" })

    const result = await attachDeliverableFile(id, pptx("Plan d'archi.pptx", 2048))

    const row = await stored(id)
    expect(result).toEqual({ ok: true, value: true })
    expect(row.fileKey).toMatch(
      new RegExp(`^freelance/missions/livrables/${workstreamId}/.+\\.pptx$`),
    )
    expect(row).toMatchObject({
      fileName: "Plan d'archi.pptx",
      contentType: PPTX_TYPE,
      size: 2048,
      url: null,
      reference: null,
    })
    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({ input: objectMatch({ Key: row.fileKey, ContentType: PPTX_TYPE }) }),
    )
  })

  it("replaces the file and deletes the previous object", async () => {
    const created = await seedDeliverable()
    const file = storedFile(created.id)
    await prisma.workstreamDeliverable.update({ where: { id: created.id }, data: file })

    await attachDeliverableFile(created.id, pptx("new.pptx"))

    const row = await stored(created.id)
    expect(row).toMatchObject({ fileName: "new.pptx", size: 1024 })
    expect(row.fileKey).not.toBe(file.fileKey)
    expect(deletedKeys()).toEqual([file.fileKey])
  })

  it("clears the reference when a file is attached", async () => {
    const { id } = await seedDeliverable({ reference: "SharePoint/Archi/v2" })

    await attachDeliverableFile(id, pptx())

    expect((await stored(id)).reference).toBeNull()
  })

  it("warns without failing when the previous object cannot be deleted", async () => {
    const created = await seedDeliverable()
    const file = storedFile(created.id)
    await prisma.workstreamDeliverable.update({ where: { id: created.id }, data: file })
    vi.mocked(adminR2.send)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new Error("r2 down"))

    const result = await attachDeliverableFile(created.id, pptx())

    expect(result.ok).toBe(true)
    expect(logger.warn).toHaveBeenCalledWith(
      objectMatch({ event: "workstream_deliverable:orphan_file", key: file.fileKey }),
    )
  })

  it.each([
    ["a zip", pptx("archive.zip"), "file_type_not_allowed"],
    ["a 33 MiB file", pptx("plan.pptx", 33 * 1024 * 1024), "file_too_large"],
    [
      "a pptx whose bytes are plain text",
      new File([textBytes("simple texte")], "plan.pptx"),
      "file_type_mismatch",
    ],
    ["an empty file", pptx("plan.pptx", 0), "file_empty"],
  ] as const)("refuses %s without writing", async (_label, file, code) => {
    const { id } = await seedDeliverable()

    const result = await attachDeliverableFile(id, file)

    expect(result).toEqual({ ok: false, error: { code } })
    expect(adminR2.send).not.toHaveBeenCalled()
    expect(await stored(id)).toMatchObject(NO_FILE)
  })

  it("accepts a file of exactly 32 MiB", async () => {
    const { id } = await seedDeliverable()

    const result = await attachDeliverableFile(id, pptx("plan.pptx", MAX_FILE_BYTES))

    expect(result.ok).toBe(true)
  })

  it("answers not_found before any upload for an unknown deliverable", async () => {
    const { id } = await seedDeliverable()
    await prisma.workstreamDeliverable.delete({ where: { id } })

    const result = await attachDeliverableFile(id, pptx())

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("removes the uploaded object when the deliverable vanished", async () => {
    const { id } = await seedDeliverable()
    // `send` est surchargé (callback ou promesse) : on le type sur sa seule forme promesse.
    const send = vi.mocked(adminR2.send as (command: unknown) => Promise<unknown>)
    send.mockImplementationOnce(async () => {
      await prisma.workstreamDeliverable.delete({ where: { id } })
      return {}
    })

    const result = await attachDeliverableFile(id, pptx())

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  it("removes the uploaded object when the transaction fails", async () => {
    const { id } = await seedDeliverable()
    const failure = new Error("db down")
    const transaction = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(failure)

    const result = attachDeliverableFile(id, pptx())

    await expect(result).rejects.toBe(failure)
    transaction.mockRestore()
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
    expect(await stored(id)).toMatchObject(NO_FILE)
  })
})

describe("detachDeliverableFile", () => {
  it("clears the file columns together and deletes the object", async () => {
    const created = await seedDeliverable()
    const file = storedFile(created.id)
    await prisma.workstreamDeliverable.update({ where: { id: created.id }, data: file })

    const result = await detachDeliverableFile(created.id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await stored(created.id)).toMatchObject(NO_FILE)
    expect(deletedKeys()).toEqual([file.fileKey])
  })

  it("does nothing for a deliverable without file", async () => {
    const { id } = await seedDeliverable()

    const result = await detachDeliverableFile(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("answers not_found for a vanished deliverable", async () => {
    const { id } = await seedDeliverable()
    await prisma.workstreamDeliverable.delete({ where: { id } })

    const result = await detachDeliverableFile(id)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteDeliverable", () => {
  it("deletes the row and its object", async () => {
    const created = await seedDeliverable()
    const file = storedFile(created.id)
    await prisma.workstreamDeliverable.update({ where: { id: created.id }, data: file })

    const result = await deleteDeliverable(created.id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.workstreamDeliverable.count()).toBe(0)
    expect(deletedKeys()).toEqual([file.fileKey])
  })

  it("discards the object of a file attached while the deletion waits for the lock", async () => {
    const { id } = await seedDeliverable()
    const attachedKey = "freelance/missions/livrables/ws/n2.pdf"

    // Un dépôt tient le verrou du livrable : la suppression doit l'attendre puis lire sa clé.
    const attach = prisma.$transaction(async (tx) => {
      await lockRow(tx, "WorkstreamDeliverable", id)
      const deletion = deleteDeliverable(id)
      await sleep(200)
      await tx.workstreamDeliverable.update({
        where: { id },
        data: {
          fileKey: attachedKey,
          fileName: "n2.pdf",
          contentType: "application/pdf",
          size: 10,
        },
      })
      // Enveloppée : l'attendre ici bloquerait sur le verrou que cette transaction tient.
      return { deletion }
    })

    expect(await (await attach).deletion).toEqual({ ok: true, value: true })
    expect(deletedKeys()).toEqual([attachedKey])
  })

  it("deletes a deliverable without file without touching R2", async () => {
    const { id } = await seedDeliverable()

    await deleteDeliverable(id)

    expect(await prisma.workstreamDeliverable.count()).toBe(0)
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("answers not_found for a vanished deliverable", async () => {
    const { id } = await seedDeliverable()
    await prisma.workstreamDeliverable.delete({ where: { id } })

    const result = await deleteDeliverable(id)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
