import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
const { log } = vi.hoisted(() => ({ log: { error: vi.fn() } }))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), child: vi.fn(() => log) } }))

import { revalidatePath } from "next/cache"

import type { Prisma } from "@/generated/prisma/client"
import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { getCurrentUser } from "@/lib/get-current-user"
import { fileNameOf } from "@/lib/assistant/attachments"
import { adminR2 } from "@/lib/r2"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedWorkstream,
  seedWorkstreamDeliverable,
} from "@/testing/prisma"

import { GET, POST } from "./route"

const FILE_NAME = "dossier d'architecture été.pdf"
const CONTENT = "%PDF-1.7 contenu du livrable"

const sent = (kind: typeof PutObjectCommand | typeof GetObjectCommand) =>
  vi.mocked(adminR2.send).mock.calls.filter(([command]) => command instanceof kind)

const context = (id: string) => ({ params: Promise.resolve({ id }) })

const upload = (file: File | null, id: string) => {
  const body = new FormData()
  if (file) body.set("file", file)
  return POST(
    new Request(`http://localhost/admin/api/deliverables/${id}/file`, { method: "POST", body }),
    context(id),
  )
}

const download = (id: string) =>
  GET(new Request(`http://localhost/admin/api/deliverables/${id}/file`), context(id))

const seedDeliverable = async (
  data: Partial<Prisma.WorkstreamDeliverableUncheckedCreateInput> = {},
) => seedWorkstreamDeliverable(await seedWorkstream(await seedAcceptedOpportunity()), data)

const withFile = {
  fileKey: "freelance/missions/livrables/ws/abc.pdf",
  fileName: FILE_NAME,
  contentType: "application/pdf",
  size: CONTENT.length,
}

beforeEach(async () => {
  await resetDatabase()
  vi.mocked(getCurrentUser).mockReset()
  // `send` est surchargé (rappel en dernier argument) : la signature à une commande se type à part
  vi.mocked(adminR2.send as (command: unknown) => Promise<unknown>)
    .mockReset()
    .mockImplementation((command) =>
      Promise.resolve(
        command instanceof GetObjectCommand
          ? { Body: { transformToWebStream: () => new Response(CONTENT).body } }
          : {},
      ),
    )
  log.error.mockReset()
})

describe("POST /admin/api/deliverables/[id]/file", () => {
  it("refuses a request without an admin session before any read or write", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))
    const id = await seedDeliverable()

    const response = upload(new File(["x"], "plan.pdf"), id)

    await expect(response).rejects.toThrow("unauthorized")
    expect(adminR2.send).not.toHaveBeenCalled()
    expect(await prisma.workstreamDeliverable.findUniqueOrThrow({ where: { id } })).toMatchObject({
      fileKey: null,
    })
  })

  it("stores an accepted file on the deliverable", async () => {
    const id = await seedDeliverable()

    const response = await upload(new File([CONTENT], FILE_NAME), id)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
    expect(await prisma.workstreamDeliverable.findUniqueOrThrow({ where: { id } })).toMatchObject({
      fileName: FILE_NAME,
      contentType: "application/pdf",
      size: CONTENT.length,
    })
    expect(sent(PutObjectCommand)).toHaveLength(1)
  })

  it("invalidates the mission screens after a successful attach only", async () => {
    const id = await seedDeliverable()

    await upload(new File(["x"], "archive.zip"), id)
    expect(revalidatePath).not.toHaveBeenCalled()
    await upload(new File([CONTENT], FILE_NAME), id)

    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(ADMIN_MISSIONS_PATH, "layout")
  })

  it("refuses an announced body over the limit plus multipart overhead without reading it", async () => {
    const id = await seedDeliverable()
    const request = new Request("http://localhost/x", {
      method: "POST",
      headers: { "Content-Length": String(MAX_FILE_BYTES + 1024 * 1024 + 1) },
      body: "texte",
    })
    const formData = vi.spyOn(request, "formData")

    const response = await POST(request, context(id))

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ code: "file_too_large" })
    expect(formData).not.toHaveBeenCalled()
    expect(sent(PutObjectCommand)).toHaveLength(0)
  })

  it("reads the body when the announced length fits the limit plus overhead or is invalid", async () => {
    const id = await seedDeliverable()
    const body = new FormData()
    body.set("file", new File([CONTENT], FILE_NAME))

    const atLimit = await POST(
      new Request("http://localhost/x", {
        method: "POST",
        headers: { "Content-Length": String(MAX_FILE_BYTES + 1024 * 1024) },
        body: "texte brut",
      }),
      context(id),
    )
    const invalid = await POST(
      new Request("http://localhost/x", {
        method: "POST",
        headers: { "Content-Length": "abc" },
        body,
      }),
      context(id),
    )

    expect(await atLimit.json()).toEqual({ code: "file_missing" })
    expect(invalid.status).toBe(200)
  })

  it.each([
    ["a zip", new File(["x"], "archive.zip"), "file_type_not_allowed"],
    ["a docx whose bytes are plain text", new File(["texte"], "note.docx"), "file_type_mismatch"],
    ["an empty file", new File([], "vide.pdf"), "file_empty"],
    ["no file field", null, "file_missing"],
  ] as const)("refuses %s with a 400 and its code", async (_label, file, code) => {
    const id = await seedDeliverable()

    const response = await upload(file, id)

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ code })
    expect(sent(PutObjectCommand)).toHaveLength(0)
  })

  it("refuses a body that is not multipart with a 400", async () => {
    const id = await seedDeliverable()

    const response = await POST(
      new Request("http://localhost/x", { method: "POST", body: "texte brut" }),
      context(id),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ code: "file_missing" })
  })

  it("answers 404 for a deleted deliverable and leaves no object behind", async () => {
    const id = await seedDeliverable()
    await prisma.workstreamDeliverable.delete({ where: { id } })

    const response = await upload(new File([CONTENT], FILE_NAME), id)

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ code: "not_found" })
    expect(sent(PutObjectCommand)).toHaveLength(0)
  })

  it("answers 404 for a blank id without reading the database", async () => {
    const response = await upload(new File([CONTENT], FILE_NAME), " ")

    expect(response.status).toBe(404)
    expect(adminR2.send).not.toHaveBeenCalled()
  })
})

describe("GET /admin/api/deliverables/[id]/file", () => {
  it("refuses a request without an admin session before any read", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))
    const id = await seedDeliverable(withFile)

    const response = download(id)

    await expect(response).rejects.toThrow("unauthorized")
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("streams the stored object with its type, an encoded inline disposition and no cache", async () => {
    const id = await seedDeliverable(withFile)

    const response = await download(id)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe(CONTENT)
    expect(response.headers.get("Content-Type")).toBe("application/pdf")
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff")
    const disposition = response.headers.get("Content-Disposition")
    expect(disposition).toMatch(/^inline; filename\*=UTF-8''[\x21-\x7e]+$/)
    expect(fileNameOf(disposition)).toBe(FILE_NAME)
    expect(
      vi
        .mocked(adminR2.send)
        .mock.calls.flatMap(([command]) =>
          command instanceof GetObjectCommand ? [command.input] : [],
        ),
    ).toEqual([{ Bucket: "test-admin-bucket", Key: withFile.fileKey }])
  })

  it("serves an Office file as an attachment typed by the catalogue", async () => {
    const id = await seedDeliverable({
      ...withFile,
      fileKey: "freelance/missions/livrables/ws/abc.docx",
      fileName: "note.docx",
      contentType: "text/plain",
    })

    const response = await download(id)

    expect(response.headers.get("Content-Type")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    expect(response.headers.get("Content-Disposition")).toMatch(/^attachment; /)
  })

  it("answers 404 for a deliverable without file, without reading R2", async () => {
    const id = await seedDeliverable()

    const response = await download(id)

    expect(response.status).toBe(404)
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("answers 404 for an unknown or blank id", async () => {
    const unknown = await download("does-not-exist")
    const blank = await download(" ")

    expect(unknown.status).toBe(404)
    expect(blank.status).toBe(404)
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("answers 404 and logs the deliverable id only when R2 returns no body", async () => {
    const id = await seedDeliverable(withFile)
    vi.mocked(adminR2.send).mockResolvedValueOnce({} as never)

    const response = await download(id)

    expect(response.status).toBe(404)
    expect(log.error).toHaveBeenCalledWith({
      event: "workstream_deliverable:file_body_missing",
      deliverableId: id,
    })
  })
})
