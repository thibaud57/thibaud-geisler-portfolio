import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import { activityReportIdSchema } from "@/lib/ids"
import { logger } from "@/lib/logger"
import { adminR2 } from "@/lib/r2"
import { objectMatch } from "@/testing/matchers"
import { imageOf } from "@/testing/upload"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedActivityReportDocument,
  seedCompany,
  seedCompanyTool,
  seedMissionPhase,
  companyIdOf,
} from "@/testing/prisma"

import {
  depositActivityReportDocument,
  removeActivityReportDocument,
} from "./activity-report-documents"

const capture = async (name = "capture.png") => new File([await imageOf("png")], name)

const objectKeys = (kind: typeof PutObjectCommand | typeof DeleteObjectCommand) =>
  vi
    .mocked(adminR2.send)
    .mock.calls.flatMap(([command]) => (command instanceof kind ? [command.input.Key] : []))

const uploadedKeys = () => objectKeys(PutObjectCommand)

const deletedKeys = () => objectKeys(DeleteObjectCommand)

// Acme client, Globex prestataire de la phase, Initech étrangère à la mission.
async function seedReport() {
  const acme = await seedCompany()
  const globex = await seedCompany({ slug: "globex", name: "Globex" })
  const initech = await seedCompany({ slug: "initech", name: "Initech" })
  const opportunityId = await seedAcceptedOpportunity({ clientId: acme.id })
  const phaseId = await seedMissionPhase(opportunityId, companyIdOf(globex))
  return {
    reportId: await seedActivityReport(opportunityId, phaseId),
    clientToolId: await seedCompanyTool(acme.id, "Timesheet"),
    contractorToolId: await seedCompanyTool(globex.id, "Portail Globex"),
    foreignToolId: await seedCompanyTool(initech.id, "Portail Initech"),
  }
}

beforeEach(async () => {
  await resetDatabase()
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
  vi.mocked(logger.warn).mockReset()
})

describe("depositActivityReportDocument", () => {
  it("deposits a capture for a tool expected by the client", async () => {
    const { reportId, clientToolId } = await seedReport()

    const result = await depositActivityReportDocument(
      reportId,
      clientToolId,
      await capture("timesheet.png"),
    )

    const stored = await prisma.activityReportDocument.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored.fileKey).toMatch(new RegExp(`^freelance/missions/cra/${reportId}/.+\\.png$`))
    expect(stored).toMatchObject({
      reportId,
      toolId: clientToolId,
      toolName: "Timesheet",
      fileName: "timesheet.png",
      contentType: "image/png",
      size: (await imageOf("png")).byteLength,
    })
    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({ input: objectMatch({ Key: stored.fileKey }) }),
    )
  })

  it("accepts a tool expected by the phase contractor", async () => {
    const { reportId, contractorToolId } = await seedReport()

    const result = await depositActivityReportDocument(reportId, contractorToolId, await capture())

    expect(result.ok).toBe(true)
    expect(await prisma.activityReportDocument.findFirstOrThrow()).toMatchObject({
      toolId: contractorToolId,
      toolName: "Portail Globex",
    })
  })

  it("refuses a tool expected by neither company", async () => {
    const { reportId, foreignToolId } = await seedReport()

    const result = await depositActivityReportDocument(reportId, foreignToolId, await capture())

    expect(result).toEqual({ ok: false, error: { code: "tool_not_expected" } })
    expect(adminR2.send).not.toHaveBeenCalled()
    expect(await prisma.activityReportDocument.count()).toBe(0)
  })

  it("refuses a file of a forbidden type without touching R2", async () => {
    const { reportId, clientToolId } = await seedReport()

    const result = await depositActivityReportDocument(
      reportId,
      clientToolId,
      await capture("script.exe"),
    )

    expect(result).toEqual({ ok: false, error: { code: "file_type_not_allowed" } })
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("answers report_not_found for an unknown report without touching R2", async () => {
    const { clientToolId } = await seedReport()
    const missing = activityReportIdSchema.parse("0198a000-0000-7000-8000-000000000000")

    const result = await depositActivityReportDocument(missing, clientToolId, await capture())

    expect(result).toEqual({ ok: false, error: { code: "report_not_found" } })
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("replaces the document of the same tool", async () => {
    const { reportId, clientToolId } = await seedReport()
    const previousKey = `freelance/missions/cra/${reportId}/old.png`
    const previousId = await seedActivityReportDocument(reportId, clientToolId, {
      fileKey: previousKey,
    })

    const result = await depositActivityReportDocument(
      reportId,
      clientToolId,
      await capture("new.png"),
    )

    const stored = await prisma.activityReportDocument.findMany()
    expect(result).toEqual({ ok: true, value: { id: previousId } })
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({ fileName: "new.png" })
    expect(stored[0]?.fileKey).not.toBe(previousKey)
    expect(deletedKeys()).toEqual([previousKey])
  })

  it("warns without failing when the replaced object cannot be deleted", async () => {
    const { reportId, clientToolId } = await seedReport()
    const previousKey = `freelance/missions/cra/${reportId}/old.png`
    await seedActivityReportDocument(reportId, clientToolId, { fileKey: previousKey })
    vi.mocked(adminR2.send)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new Error("r2 down"))

    const result = await depositActivityReportDocument(reportId, clientToolId, await capture())

    expect(result.ok).toBe(true)
    expect(logger.warn).toHaveBeenCalledWith(
      objectMatch({ event: "activity_report_document:orphan_file", key: previousKey }),
    )
  })

  it("removes the uploaded object when the report vanished", async () => {
    const { reportId, clientToolId } = await seedReport()
    // Le CRA disparaît pendant le téléversement : l'écriture, sous verrou, ne le trouve plus.
    // `send` est surchargé avec un callback `void` : seul `never` accepte une implémentation asynchrone.
    const vanish = () => prisma.activityReport.delete({ where: { id: reportId } }).then(() => ({}))
    vi.mocked(adminR2.send).mockImplementationOnce(vanish as never)

    const result = await depositActivityReportDocument(reportId, clientToolId, await capture())

    expect(result).toEqual({ ok: false, error: { code: "report_not_found" } })
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })
})

describe("removeActivityReportDocument", () => {
  it("deletes the row and its object", async () => {
    const { reportId, clientToolId } = await seedReport()
    const fileKey = `freelance/missions/cra/${reportId}/old.png`
    const id = await seedActivityReportDocument(reportId, clientToolId, { fileKey })

    const result = await removeActivityReportDocument(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.activityReportDocument.count()).toBe(0)
    expect(deletedKeys()).toEqual([fileKey])
  })

  it("answers not_found for an unknown document", async () => {
    const { reportId, clientToolId } = await seedReport()
    const id = await seedActivityReportDocument(reportId, clientToolId)
    await prisma.activityReportDocument.delete({ where: { id } })

    const result = await removeActivityReportDocument(id)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect(adminR2.send).not.toHaveBeenCalled()
  })
})
