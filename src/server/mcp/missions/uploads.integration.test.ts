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

import { isoDayToDate } from "@/lib/date-time"
import { adminR2 } from "@/lib/r2"
import {
  prisma,
  resetDatabase,
  seedActivityReport,
  seedClientMission,
  seedCompanyTool,
  seedContractDocument,
  seedMissionPhase,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"
import { jsonOf, setupMcpSession, textOf, ticketCount } from "@/testing/mcp"
import { imageOf, mockedAdminR2Send } from "@/testing/upload"

import { missionsUploads } from "./uploads"

const send = mockedAdminR2Send()

const documentTarget = (id: string) =>
  ({ kind: "record", entity: "contract-document", id, slot: "file" }) as const
const reportTarget = (id: string, name?: string) =>
  ({ kind: "record", entity: "activity-report", id, slot: "document", name }) as const

const png = async () => ({ bytes: await imageOf("png", 64), extension: "png" as const })

// Acme cliente via Globex, une pièce de Globex et un CRA dont le client attend « Tempo ».
async function seedFixture() {
  const { acme, globex: globexId, opportunityId: missionId } = await seedClientMission()
  const phaseId = await seedMissionPhase(missionId, globexId)
  const reportId = await seedActivityReport(missionId, phaseId)
  const toolId = await seedCompanyTool(acme, "Tempo")
  const documentId = await seedContractDocument(globexId, { reference: "BC-0001" })
  return { acme, globexId, missionId, phaseId, reportId, toolId, documentId }
}

beforeEach(async () => {
  await resetDatabase([...MISSION_TEST_TABLES, "McpUploadTicket"])
  send.mockReset().mockResolvedValue({})
  vi.mocked(adminR2.send).mockResolvedValue({} as never)
})

describe("missionsUploads targets", () => {
  it("exposes the two targets and no fixed file", () => {
    expect(missionsUploads.entities).toEqual(["contract-document", "activity-report"])
    expect(missionsUploads.slots).toEqual({
      file: ["png", "jpg", "webp", "pdf"],
      document: ["png", "jpg", "webp", "pdf"],
    })
    expect(missionsUploads.files).toEqual({})
  })
})

describe("missionsUploads.store", () => {
  it("replaces the file of a contract document", async () => {
    const { documentId } = await seedFixture()
    await prisma.contractDocument.update({
      where: { id: documentId },
      data: { fileKey: "freelance/missions/pieces/old.pdf", fileName: "old.pdf", size: 10 },
    })

    const result = await missionsUploads.store(documentTarget(documentId), await png())

    const stored = await prisma.contractDocument.findUniqueOrThrow({ where: { id: documentId } })
    expect(result).toMatchObject({
      ok: true,
      value: {
        key: stored.fileKey,
        path: null,
        cascade: [{ entity: "file", ids: ["freelance/missions/pieces/old.pdf"] }],
      },
    })
    expect(stored.fileKey).not.toBe("freelance/missions/pieces/old.pdf")
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout")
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
    const { documentId } = await seedFixture()
    await prisma.contractDocument.delete({ where: { id: documentId } })

    const result = await missionsUploads.store(documentTarget(documentId), await png())

    expect(result).toEqual({ ok: false, error: { code: "target_gone" } })
    expect(send).not.toHaveBeenCalled()
  })
})

describe("missionsUploads.check", () => {
  it("accepts existing targets", async () => {
    const { documentId, reportId } = await seedFixture()

    const results = await Promise.all([
      missionsUploads.check(documentTarget(documentId)),
      missionsUploads.check(reportTarget(reportId, "Tempo")),
    ])

    expect(results).toEqual([null, null])
  })

  it("refuses a tool the report does not expect and lists the expected ones", async () => {
    const { reportId } = await seedFixture()

    const message = await missionsUploads.check(reportTarget(reportId, "Jira"))

    expect(message).toContain("Tempo")
  })

  it("refuses a document on a sent report, before and after the ticket", async () => {
    const { reportId } = await seedFixture()
    await prisma.activityReport.update({
      where: { id: reportId },
      data: { sentAt: isoDayToDate("2027-02-02") },
    })
    const target = reportTarget(reportId, "Tempo")

    const message = await missionsUploads.check(target)
    const stored = await missionsUploads.store(target, await png())

    expect(message).toContain("sent")
    expect(stored).toEqual({ ok: false, error: { code: "file_rejected", reason: message } })
    expect(send).not.toHaveBeenCalled()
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

  it("refuses an unknown document and an unknown slot for a record", async () => {
    const { documentId } = await seedFixture()

    const unknown = await missionsUploads.check(documentTarget("missing"))
    const wrongSlot = await missionsUploads.check({
      kind: "record",
      entity: "contract-document",
      id: documentId,
      slot: "document",
    })

    expect(unknown).toContain("missions_query")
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

  it("issues a ticket for an existing document", async () => {
    const { documentId } = await seedFixture()

    const result = await call(
      "missions_upload",
      uploadArgs({ entity: "contract-document", id: documentId, slot: "file" }),
    )

    expect(result.isError).toBeFalsy()
    expect(jsonOf(result)).toMatchObject({
      uploadUrl: expect.stringContaining("/api/mcp/uploads/") as unknown,
      command: expect.stringContaining("curl") as unknown,
    })
    expect(await ticketCount()).toBe(1)
  })

  it("refuses a tool the report does not expect, an unknown document and an SVG, without ticket", async () => {
    const { reportId } = await seedFixture()

    const unexpectedTool = await call(
      "missions_upload",
      uploadArgs({ entity: "activity-report", id: reportId, slot: "document", name: "Jira" }),
    )
    const unknownDocument = await call(
      "missions_upload",
      uploadArgs({ entity: "contract-document", id: "missing", slot: "file" }),
    )
    const svg = await call(
      "missions_upload",
      uploadArgs({
        entity: "contract-document",
        id: "missing",
        slot: "file",
        contentType: "image/svg+xml",
      }),
    )

    expect([unexpectedTool, unknownDocument, svg].map(({ isError }) => isError)).toEqual([
      true,
      true,
      true,
    ])
    expect(textOf(unexpectedTool)).toContain("Tempo")
    expect(textOf(unknownDocument)).toContain("missions_query")
    expect(await ticketCount()).toBe(0)
  })
})
