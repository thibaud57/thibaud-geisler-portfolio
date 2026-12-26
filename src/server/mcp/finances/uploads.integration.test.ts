import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { childLog } = vi.hoisted(() => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  // Même espion à chaque niveau : mcpLoggerFor enchaîne .child({ domain, keyId }) sur le logger de la requête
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

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { placementReportKey } from "@/lib/asset-keys"
import { placementStatementIdSchema } from "@/lib/ids"
import { adminR2 } from "@/lib/r2"
import { rateLimiter } from "@/lib/rate-limiter"
import { deleteStatement } from "@/server/finances/placements"
import { pdfBytes } from "@/testing/files"
import { statement } from "@/testing/finances"
import { setupMcpSession, textOf, ticketCount } from "@/testing/mcp"
import { prisma, resetDatabase, seedLoan, seedPlacement } from "@/testing/prisma"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"
import { putTo, ticketUrlOf, uploadArgs } from "@/testing/mcp-upload"
import { deletedKeys, imageOf, mockedAdminR2Send, uploadedKeys } from "@/testing/upload"

const { call } = setupMcpSession("finances")

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-15T10:00:00Z") })
  await resetDatabase([...FINANCE_TEST_TABLES, "McpUploadTicket"])
  rateLimiter.reset()
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
})

afterEach(() => {
  vi.useRealTimers()
})

const MISSING_ID = "0193c0de-0000-7000-8000-000000000001"
const OLD_KEY = placementReportKey("ancien-rapport-fictif", "pdf")

const documentArgs = (id: string) => ({
  ...uploadArgs("loan", id, "document"),
  name: "Offre de prêt",
})

const reportArgs = (id: string, contentType?: string) =>
  uploadArgs("placement-statement", id, "report", contentType)

const ticketUrl = ticketUrlOf("finances", call)

// Deux relevés, le plus récent visé : le domaine garde toujours au moins un relevé.
async function seedStatements(report: { fileKey?: string; fileName?: string; size?: number } = {}) {
  const placementId = await seedPlacement({
    placement: { name: "PEA Acme", updatedAt: new Date("2027-03-01T10:00:00Z") },
    statements: [
      statement("2025-12-31", 1200000),
      { ...statement("2026-12-31", 1940000, 600000), ...report },
    ],
  })
  const { id } = await prisma.placementStatement.findFirstOrThrow({
    where: { placementId },
    orderBy: { on: "desc" },
  })
  return { placementId, id: placementStatementIdSchema.parse(id) }
}

const seedReportedStatement = () =>
  seedStatements({ fileKey: OLD_KEY, fileName: "rapport.pdf", size: 10 })

const storedStatement = (id: string) =>
  prisma.placementStatement.findUniqueOrThrow({ where: { id } })

describe("finances_upload on a loan", () => {
  it("adds a document to a loan under its name", async () => {
    const loanId = await seedLoan()

    const result = await putTo(await ticketUrl(documentArgs(loanId)), pdfBytes())

    const [document] = await prisma.loanDocument.findMany()
    expect(document).toMatchObject({ loanId, fileName: "Offre de prêt.pdf" })
    expect(document?.fileKey).toMatch(/^freelance\/finances\/dettes\/.+\.pdf$/)
    expect(result).toEqual({
      status: 200,
      body: { key: document?.fileKey, path: null, cascade: [] },
    })
    expect(uploadedKeys()).toEqual([document?.fileKey])
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("keeps the name of a document out of the logs", async () => {
    const loanId = await seedLoan()

    await ticketUrl({ ...documentArgs(loanId), name: "Avance Jane Doe" })

    expect(childLog.info).toHaveBeenCalledWith({
      event: "mcp:upload_ticket_issued",
      target: { kind: "record", entity: "loan", id: loanId, slot: "document" },
    })
  })

  it("refuses a loan document without a name", async () => {
    const loanId = await seedLoan()

    const result = await call("finances_upload", uploadArgs("loan", loanId, "document"))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("needs name")
    expect(await ticketCount()).toBe(0)
  })
})

describe("finances_upload on a placement statement", () => {
  it("refuses a name on a statement report", async () => {
    const { id } = await seedStatements()

    const result = await call("finances_upload", { ...reportArgs(id), name: "Rapport" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("takes no name")
    expect(await ticketCount()).toBe(0)
  })

  it("sets then replaces the report of a statement", async () => {
    const { id } = await seedStatements()
    const before = await storedStatement(id)
    const image = await imageOf("png")

    const first = await putTo(await ticketUrl(reportArgs(id)), pdfBytes())
    const pdf = await storedStatement(id)
    const second = await putTo(await ticketUrl(reportArgs(id, "image/png")), image)

    const replaced = await storedStatement(id)
    expect(first).toEqual({ status: 200, body: { key: pdf.fileKey, path: null, cascade: [] } })
    expect(pdf.fileKey).toMatch(/^freelance\/finances\/placements\/.+\.pdf$/)
    expect(second.body).toEqual({
      key: replaced.fileKey,
      path: null,
      cascade: [{ entity: "file", ids: [pdf.fileKey] }],
    })
    expect(replaced).toEqual({
      ...before,
      fileKey: replaced.fileKey,
      fileName: "PEA Acme · 2026-12-31.png",
      size: image.length,
    })
    expect(deletedKeys()).toEqual([pdf.fileKey])
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("refuses a ticket for a statement that does not exist", async () => {
    const result = await call("finances_upload", reportArgs(MISSING_ID))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("finances_search or finances_query")
    expect(await ticketCount()).toBe(0)
  })

  it("stores nothing for a statement deleted since the ticket", async () => {
    const { id } = await seedStatements()
    const uploadUrl = await ticketUrl(reportArgs(id))
    await prisma.placementStatement.delete({ where: { id } })

    const result = await putTo(uploadUrl, pdfBytes())

    expect(result.status).toBe(404)
    expect(uploadedKeys()).toEqual([])
  })

  it("drops the object when the statement is gone at upload", async () => {
    const { placementId, id } = await seedStatements()
    const uploadUrl = await ticketUrl(reportArgs(id))
    // Le dépôt de l'objet précède l'écriture : y supprimer le relevé le fait disparaître entre la relecture et l'écriture.
    mockedAdminR2Send().mockImplementationOnce(async () => {
      await deleteStatement(placementId, id)
      return {}
    })

    const result = await putTo(uploadUrl, pdfBytes())

    expect(result).toEqual({
      status: 404,
      body: { error: expect.stringContaining("no longer exists") as unknown },
    })
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  it("keeps the previous report when the placement changes while the file is stored", async () => {
    const { placementId, id } = await seedReportedStatement()
    const uploadUrl = await ticketUrl(reportArgs(id))
    mockedAdminR2Send().mockImplementationOnce(async () => {
      await prisma.placement.update({ where: { id: placementId }, data: { name: "PEA Initech" } })
      return {}
    })

    const result = await putTo(uploadUrl, pdfBytes())

    expect(result).toEqual({
      status: 422,
      body: { error: expect.stringContaining("finances_fetch") as unknown },
    })
    expect(await storedStatement(id)).toMatchObject({ fileKey: OLD_KEY })
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  it("refuses a file type outside images and PDF", async () => {
    const { id } = await seedStatements()

    const result = await call("finances_upload", reportArgs(id, "image/gif"))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("application/pdf")
    expect(await ticketCount()).toBe(0)
  })
})
