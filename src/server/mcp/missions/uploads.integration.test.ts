import { beforeEach, describe, expect, it, vi } from "vitest"

const { childLog } = vi.hoisted(() => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  log.child.mockReturnValue(log)
  return { childLog: log }
})
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => childLog), warn: vi.fn() } }))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { revalidatePath } from "next/cache"

import { adminR2 } from "@/lib/r2"
import {
  companyIdOf,
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedCompany,
  seedCompanyTool,
  seedContractDocument,
  seedMissionPhase,
  seedWorkstream,
  seedWorkstreamDeliverable,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"
import { jsonOf, setupMcpSession, textOf, ticketCount } from "@/testing/mcp"
import { imageOf, mockedAdminR2Send } from "@/testing/upload"

import { missionsUploads } from "./uploads"

const send = mockedAdminR2Send()

const deliverableTarget = (id: string) =>
  ({ kind: "record", entity: "workstream-deliverable", id, slot: "file" }) as const
const documentTarget = (id: string) =>
  ({ kind: "record", entity: "contract-document", id, slot: "file" }) as const
const reportTarget = (id: string, name?: string) =>
  ({ kind: "record", entity: "activity-report", id, slot: "document", name }) as const

const png = async () => ({ bytes: await imageOf("png", 64), extension: "png" as const })

// Acme cliente via Globex, un livrable, une pièce de Globex et un CRA dont le client attend « Tempo ».
async function seedFixture() {
  const acme = await seedCompany({ slug: "acme", name: "Acme" })
  const globex = await seedCompany({ slug: "globex", name: "Globex" })
  const globexId = companyIdOf(globex)
  const missionId = await seedAcceptedOpportunity({ clientId: acme.id, intermediaryId: globex.id })
  const phaseId = await seedMissionPhase(missionId, globexId)
  const reportId = await seedActivityReport(missionId, phaseId)
  const toolId = await seedCompanyTool(acme.id, "Tempo")
  const workstreamId = await seedWorkstream(missionId)
  const deliverableId = await seedWorkstreamDeliverable(workstreamId, {
    label: "Dossier d'architecture",
    reference: "DOC-1",
  })
  const documentId = await seedContractDocument(globexId, { reference: "BC-0001" })
  return { acme, globexId, missionId, phaseId, reportId, toolId, deliverableId, documentId }
}

beforeEach(async () => {
  await resetDatabase([...MISSION_TEST_TABLES, "McpUploadTicket"])
  send.mockReset().mockResolvedValue({})
  vi.mocked(adminR2.send).mockResolvedValue({} as never)
})

describe("missionsUploads targets", () => {
  it("exposes the three targets and no fixed file", () => {
    expect(missionsUploads.entities).toEqual([
      "workstream-deliverable",
      "contract-document",
      "activity-report",
    ])
    expect(missionsUploads.slots).toEqual({
      file: ["png", "jpg", "webp", "pdf"],
      document: ["png", "jpg", "webp", "pdf"],
    })
    expect(missionsUploads.files).toEqual({})
  })
})

describe("missionsUploads.store", () => {
  it("replaces the location of a deliverable with the file and removes the old object", async () => {
    const { deliverableId } = await seedFixture()
    await prisma.workstreamDeliverable.update({
      where: { id: deliverableId },
      data: {
        reference: null,
        fileKey: "freelance/missions/livrables/old.pdf",
        fileName: "old.pdf",
        size: 10,
      },
    })

    const result = await missionsUploads.store(deliverableTarget(deliverableId), await png())

    const stored = await prisma.workstreamDeliverable.findUniqueOrThrow({
      where: { id: deliverableId },
    })
    expect(result).toMatchObject({
      ok: true,
      value: {
        key: stored.fileKey,
        path: null,
        cascade: [{ entity: "file", ids: ["freelance/missions/livrables/old.pdf"] }],
      },
    })
    expect(stored).toMatchObject({
      reference: null,
      url: null,
      fileName: "Dossier d'architecture.png",
    })
    expect(send.mock.calls.map(([command]) => command.constructor.name)).toEqual([
      "PutObjectCommand",
      "DeleteObjectCommand",
    ])
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout")
  })

  it("clears the reference of a deliverable", async () => {
    const { deliverableId } = await seedFixture()

    await missionsUploads.store(deliverableTarget(deliverableId), await png())

    const stored = await prisma.workstreamDeliverable.findUniqueOrThrow({
      where: { id: deliverableId },
    })
    expect(stored.reference).toBeNull()
    expect(stored.fileKey).not.toBeNull()
  })

  it("replaces the file of a contract document", async () => {
    const { documentId } = await seedFixture()
    await prisma.contractDocument.update({
      where: { id: documentId },
      data: { fileKey: "freelance/missions/pieces/old.pdf", fileName: "old.pdf", size: 10 },
    })

    const result = await missionsUploads.store(documentTarget(documentId), await png())

    const stored = await prisma.contractDocument.findUniqueOrThrow({ where: { id: documentId } })
    expect(result).toMatchObject({ ok: true, value: { key: stored.fileKey } })
    expect(stored.fileKey).not.toBe("freelance/missions/pieces/old.pdf")
    expect(send.mock.calls.map(([command]) => command.constructor.name)).toEqual([
      "PutObjectCommand",
      "DeleteObjectCommand",
    ])
  })

  it("deposits the document of an expected report tool", async () => {
    const { reportId, toolId } = await seedFixture()

    const result = await missionsUploads.store(reportTarget(reportId, "Tempo"), await png())

    const documents = await prisma.activityReportDocument.findMany({ where: { reportId } })
    expect(result).toMatchObject({ ok: true, value: { key: documents[0]?.fileKey } })
    expect(documents).toEqual([expect.objectContaining({ toolId, toolName: "Tempo" })])
  })

  it("writes nothing when the target is gone", async () => {
    const { deliverableId } = await seedFixture()
    await prisma.workstreamDeliverable.delete({ where: { id: deliverableId } })

    const result = await missionsUploads.store(deliverableTarget(deliverableId), await png())

    expect(result).toEqual({ ok: false, error: { code: "target_gone" } })
    expect(send).not.toHaveBeenCalled()
  })
})

describe("missionsUploads.check", () => {
  it("accepts existing targets", async () => {
    const { deliverableId, documentId, reportId } = await seedFixture()

    const results = await Promise.all([
      missionsUploads.check(deliverableTarget(deliverableId)),
      missionsUploads.check(documentTarget(documentId)),
      missionsUploads.check(reportTarget(reportId, "Tempo")),
    ])

    expect(results).toEqual([null, null, null])
  })

  it("refuses a tool the report does not expect and lists the expected ones", async () => {
    const { reportId } = await seedFixture()

    const message = await missionsUploads.check(reportTarget(reportId, "Jira"))

    expect(message).toContain("Tempo")
  })

  it("refuses an ambiguous tool name", async () => {
    const { reportId, globexId } = await seedFixture()
    await seedCompanyTool(globexId, "Tempo")

    const message = await missionsUploads.check(reportTarget(reportId, "Tempo"))

    expect(message).toContain("Tempo · Acme")
    expect(message).toContain("Tempo · Globex")
  })

  it("refuses a report document without a name", async () => {
    const { reportId } = await seedFixture()

    const message = await missionsUploads.check(reportTarget(reportId))

    expect(message).toContain("name")
  })

  it("refuses an unknown deliverable and an unknown slot for a record", async () => {
    const { deliverableId } = await seedFixture()

    const unknown = await missionsUploads.check(deliverableTarget("missing"))
    const wrongSlot = await missionsUploads.check({
      kind: "record",
      entity: "workstream-deliverable",
      id: deliverableId,
      slot: "document",
    })

    expect(unknown).toContain("missions_fetch")
    expect(wrongSlot).toContain('"file"')
  })

  it("refuses a fixed file, the domain having none", async () => {
    const message = await missionsUploads.check({ kind: "file", file: "cv-fr" })

    expect(message).toContain("fixed file")
  })
})

describe("missions_upload", () => {
  const { call } = setupMcpSession("missions")

  const uploadArgs = (fields: Record<string, unknown>) => ({
    contentType: "image/png",
    size: 1024,
    ...fields,
  })

  it("issues a ticket for an existing deliverable", async () => {
    const { deliverableId } = await seedFixture()

    const result = await call(
      "missions_upload",
      uploadArgs({ entity: "workstream-deliverable", id: deliverableId, slot: "file" }),
    )

    expect(result.isError).toBeFalsy()
    expect(jsonOf(result)).toMatchObject({
      uploadUrl: expect.stringContaining("/api/mcp/uploads/") as unknown,
      command: expect.stringContaining("curl") as unknown,
    })
    expect(await ticketCount()).toBe(1)
  })

  it("refuses a tool the report does not expect, an unknown deliverable and an SVG, without ticket", async () => {
    const { reportId } = await seedFixture()

    const unexpectedTool = await call(
      "missions_upload",
      uploadArgs({ entity: "activity-report", id: reportId, slot: "document", name: "Jira" }),
    )
    const unknownDeliverable = await call(
      "missions_upload",
      uploadArgs({ entity: "workstream-deliverable", id: "missing", slot: "file" }),
    )
    const svg = await call(
      "missions_upload",
      uploadArgs({
        entity: "workstream-deliverable",
        id: "missing",
        slot: "file",
        contentType: "image/svg+xml",
      }),
    )

    expect([unexpectedTool, unknownDeliverable, svg].map(({ isError }) => isError)).toEqual([
      true,
      true,
      true,
    ])
    expect(textOf(unexpectedTool)).toContain("Tempo")
    expect(textOf(unknownDeliverable)).toContain("missions_fetch")
    expect(await ticketCount()).toBe(0)
  })
})
