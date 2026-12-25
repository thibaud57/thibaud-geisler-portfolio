import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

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

import { PUT } from "@/app/api/mcp/uploads/[ticket]/route"
import { ADMIN_ROOT } from "@/lib/admin/routes"
import { isoDayToDate } from "@/lib/date-time"
import { adminR2 } from "@/lib/r2"
import { rateLimiter } from "@/lib/rate-limiter"
import { NO_PURCHASE_FILE } from "@/testing/comptabilite"
import { pdfBytes } from "@/testing/files"
import { jsonOf, setupMcpSession, textOf, ticketCount } from "@/testing/mcp"
import {
  FEBRUARY,
  FEBRUARY_RETURN,
  JULY_DEPOSIT,
  prisma,
  resetDatabase,
  seedFebruaryPayments,
  seedFebruaryReturn,
  seedInvoicedMission,
  seedJulyDeposit,
  seedMonthlyVatPublisher,
  seedPurchase,
  seedUrssafDeclaration,
  storedInvoice,
  storedPurchase,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"
import { deletedKeys, imageOf, mockedAdminR2Send, uploadedKeys, type Bytes } from "@/testing/upload"

const { call } = setupMcpSession("comptabilite")

beforeEach(async () => {
  // Les périodes déclarables dépendent du jour.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-04-10T10:00:00Z") })
  await resetDatabase([...ACCOUNTING_TEST_TABLES, "McpUploadTicket"])
  rateLimiter.reset()
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
})

afterEach(() => {
  vi.useRealTimers()
})

const MISSING_ID = "0193c0de-0000-7000-8000-000000000001"
const OLD_KEY = "freelance/comptabilite/factures/ancienne-facture-fictive.pdf"

const uploadArgs = (entity: string, id: string, slot: string, contentType = "application/pdf") => ({
  entity,
  id,
  slot,
  contentType,
  size: 1024 * 1024,
})

const invoiceArgs = (id: string) => uploadArgs("invoice", id, "pdf")

const ticketUrl = async (args: Record<string, unknown>) =>
  z.object({ uploadUrl: z.string() }).parse(jsonOf(await call("comptabilite_upload", args)))
    .uploadUrl

// La vraie route, comme `curl --upload-file` sur l'adresse rendue par l'outil.
async function putTo(uploadUrl: string, bytes: Bytes) {
  const request = new NextRequest(uploadUrl, {
    method: "PUT",
    headers: { "Content-Length": String(bytes.length) },
    body: bytes,
  })
  const response = await PUT(request, {
    params: Promise.resolve({ ticket: uploadUrl.split("/").at(-1) ?? "" }),
  })
  const body: unknown = await response.json()
  return { status: response.status, body }
}

const seedInvoiceOnly = async (
  data: Parameters<Awaited<ReturnType<typeof seedInvoicedMission>>>[0] = {},
) => (await seedInvoicedMission())(data)

const seedUrssafRecord = async () => {
  await seedFebruaryPayments()
  return seedUrssafDeclaration({ notes: "Accusé à joindre" })
}

const seedReturnRecord = async () => {
  await seedMonthlyVatPublisher()
  return seedFebruaryReturn()
}

const RECEIPTS = [
  {
    entity: "urssaf-declaration",
    key: FEBRUARY,
    seed: seedUrssafRecord,
    records: () => prisma.urssafDeclaration.findMany(),
    remove: () => prisma.urssafDeclaration.deleteMany(),
  },
  {
    entity: "vat-declaration",
    key: FEBRUARY_RETURN,
    seed: seedReturnRecord,
    records: () => prisma.vatDeclaration.findMany(),
    remove: () => prisma.vatDeclaration.deleteMany(),
  },
]

describe("comptabilite_upload on an invoice", () => {
  it("attaches an invoice PDF through a one-time ticket", async () => {
    const id = await seedInvoiceOnly()
    const uploadUrl = await ticketUrl(invoiceArgs(id))

    const first = await putTo(uploadUrl, pdfBytes())
    const second = await putTo(uploadUrl, pdfBytes())

    const stored = await storedInvoice(id)
    expect(first).toEqual({
      status: 200,
      body: { key: stored.fileKey, path: null, cascade: [] },
    })
    expect(stored.fileKey).toMatch(/^freelance\/comptabilite\/factures\/.+\.pdf$/)
    expect(stored.fileName).toBe("F202701-1.pdf")
    expect(uploadedKeys()).toEqual([stored.fileKey])
    expect(second.status).toBe(404)
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("replaces the previous PDF and names it in the cascade", async () => {
    const id = await seedInvoiceOnly({ fileKey: OLD_KEY, fileName: "ancienne.pdf", size: 10 })

    const result = await putTo(await ticketUrl(invoiceArgs(id)), pdfBytes())

    expect(result.body).toMatchObject({ cascade: [{ entity: "file", ids: [OLD_KEY] }] })
    expect(deletedKeys()).toEqual([OLD_KEY])
  })

  it("refuses an image for an invoice", async () => {
    const id = await seedInvoiceOnly()

    const result = await call("comptabilite_upload", uploadArgs("invoice", id, "pdf", "image/png"))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("application/pdf")
    expect(await ticketCount()).toBe(0)
  })

  it("says why a stored invoice cannot be rewritten and keeps no object", async () => {
    const id = await seedInvoiceOnly({
      number: "FA-12",
      fileKey: OLD_KEY,
      fileName: "ancienne.pdf",
      size: 10,
    })

    const result = await putTo(await ticketUrl(invoiceArgs(id)), pdfBytes())

    expect(result.status).toBe(422)
    expect(result.body).toEqual({ error: expect.stringContaining("number_invalid") as unknown })
    expect(result.body).toEqual({
      error: expect.stringContaining("comptabilite_update") as unknown,
    })
    expect(deletedKeys()).toEqual(uploadedKeys())
  })
})

describe("comptabilite_upload on a purchase", () => {
  it("attaches the invoice of a purchase, a PDF then an image", async () => {
    const id = await seedPurchase(NO_PURCHASE_FILE)
    const image = await imageOf("png")

    const first = await putTo(await ticketUrl(uploadArgs("purchase", id, "receipt")), pdfBytes())
    const pdf = await storedPurchase(id)
    const second = await putTo(
      await ticketUrl(uploadArgs("purchase", id, "receipt", "image/png")),
      image,
    )

    const replaced = await storedPurchase(id)
    expect(first).toEqual({ status: 200, body: { key: pdf.fileKey, path: null, cascade: [] } })
    expect(pdf.fileKey).toMatch(/^freelance\/comptabilite\/achats\/.+\.pdf$/)
    expect(pdf.fileName).toBe("Écran 27 pouces.pdf")
    expect(second.body).toEqual({
      key: replaced.fileKey,
      path: null,
      cascade: [{ entity: "file", ids: [pdf.fileKey] }],
    })
    expect(replaced).toMatchObject({ fileName: "Écran 27 pouces.png", size: image.length })
    expect(deletedKeys()).toEqual([pdf.fileKey])
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })
})

describe("comptabilite_upload on a declaration", () => {
  it.each([
    ["a URSSAF month", "urssaf-declaration", FEBRUARY, "pdf", "février 2027.pdf", seedUrssafRecord],
    [
      "a CA3 return",
      "vat-declaration",
      FEBRUARY_RETURN,
      "png",
      "Février 2027.png",
      seedReturnRecord,
    ],
    [
      "an instalment",
      "vat-declaration",
      JULY_DEPOSIT,
      "pdf",
      "Acompte juillet 2026.pdf",
      () => seedJulyDeposit(),
    ],
  ])("attaches the receipt of %s", async (_label, entity, key, extension, fileName, seed) => {
    await seed()
    const contentType = extension === "png" ? "image/png" : "application/pdf"
    const bytes = extension === "png" ? await imageOf("png") : pdfBytes()

    const result = await putTo(
      await ticketUrl(uploadArgs(entity, key, "receipt", contentType)),
      bytes,
    )

    const records = [
      ...(await prisma.urssafDeclaration.findMany()),
      ...(await prisma.vatDeclaration.findMany()),
    ]
    expect(records).toMatchObject([{ fileName, size: bytes.length, declaredOn: null }])
    expect(records[0]?.fileKey).toMatch(/^freelance\/comptabilite\/declarations\//)
    expect(result).toEqual({
      status: 200,
      body: { key: records[0]?.fileKey, path: null, cascade: [] },
    })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("keeps the tracking and the frozen amounts of a declared period", async () => {
    await seedFebruaryPayments()
    await seedUrssafDeclaration({
      declaredOn: isoDayToDate("2027-03-05"),
      declaredRevenueEuros: 100,
      declaredContributionsEuros: 26,
      notes: "Déclarée en ligne",
      fileKey: "freelance/comptabilite/declarations/accuse-fictif.pdf",
      fileName: "accuse.pdf",
      size: 10,
    })

    const result = await putTo(
      await ticketUrl(uploadArgs("urssaf-declaration", FEBRUARY, "receipt")),
      pdfBytes(),
    )

    expect(await prisma.urssafDeclaration.findMany()).toMatchObject([
      {
        declaredOn: isoDayToDate("2027-03-05"),
        declaredRevenueEuros: 100,
        declaredContributionsEuros: 26,
        notes: "Déclarée en ligne",
        dueOn: isoDayToDate("2027-03-31"),
      },
    ])
    expect(result.body).toMatchObject({
      cascade: [{ entity: "file", ids: ["freelance/comptabilite/declarations/accuse-fictif.pdf"] }],
    })
    expect(deletedKeys()).toEqual(["freelance/comptabilite/declarations/accuse-fictif.pdf"])
  })

  it.each([
    ["urssaf-declaration", FEBRUARY, seedFebruaryPayments],
    ["vat-declaration", FEBRUARY_RETURN, seedMonthlyVatPublisher],
  ])("refuses a %s ticket for a period without record", async (entity, key, seed) => {
    await seed()

    const result = await call("comptabilite_upload", uploadArgs(entity, key, "receipt"))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("has no record yet")
    expect(textOf(result)).toContain("comptabilite_update")
    expect(await ticketCount()).toBe(0)
  })
})

describe("comptabilite_upload refusals", () => {
  it.each([
    [
      "the invoice slot on a declaration",
      uploadArgs("urssaf-declaration", FEBRUARY, "pdf"),
      '"receipt"',
    ],
    ["the receipt slot on an invoice", uploadArgs("invoice", MISSING_ID, "receipt"), '"pdf"'],
    ["the invoice slot on a purchase", uploadArgs("purchase", MISSING_ID, "pdf"), '"receipt"'],
    ["an unknown purchase", uploadArgs("purchase", MISSING_ID, "receipt"), "No purchase"],
    ["an unknown invoice", invoiceArgs(MISSING_ID), "No invoice"],
    ["an invoice id that is not one", invoiceArgs("F202701-1"), "No invoice"],
    [
      "a key that is not a period",
      uploadArgs("urssaf-declaration", "2027-02", "receipt"),
      "urssaf:YYYY-MM",
    ],
    [
      "a key of the other declaration",
      uploadArgs("vat-declaration", FEBRUARY, "receipt"),
      "vat:<KIND>:YYYY-MM-DD",
    ],
    [
      "a period the payments do not give",
      uploadArgs("urssaf-declaration", "urssaf:2020-01", "receipt"),
      "period_not_found",
    ],
    ["a name", { ...invoiceArgs(MISSING_ID), name: "Facture" }, "takes no name"],
    ["a fixed file", { file: "cv-fr", contentType: "application/pdf", size: 10 }, "fixed file"],
    ["an accounting rate", uploadArgs("accounting-rate", MISSING_ID, "pdf"), "entity"],
  ])("refuses %s without issuing a ticket", async (_label, args, hint) => {
    const result = await call("comptabilite_upload", args)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(hint)
    expect(textOf(result)).not.toContain("internal error")
    expect(await ticketCount()).toBe(0)
  })
})

describe("comptabilite_upload on a target gone", () => {
  const gone = {
    status: 404,
    body: { error: expect.stringContaining("comptabilite_search") as unknown },
  }

  it("reports a target gone at upload time", async () => {
    const id = await seedInvoiceOnly()
    const uploadUrl = await ticketUrl(invoiceArgs(id))
    await prisma.invoice.delete({ where: { id } })

    const result = await putTo(uploadUrl, pdfBytes())

    expect(result).toEqual(gone)
    expect(uploadedKeys()).toEqual([])
  })

  it.each(RECEIPTS)(
    "does not recreate a $entity record cleared since the ticket",
    async ({ entity, key, seed, records, remove }) => {
      await seed()
      const uploadUrl = await ticketUrl(uploadArgs(entity, key, "receipt"))
      await remove()

      const result = await putTo(uploadUrl, pdfBytes())

      expect(result).toEqual(gone)
      expect(await records()).toEqual([])
      expect(uploadedKeys()).toEqual([])
    },
  )

  // Le dépôt de l'objet précède l'écriture : y effacer la fiche la fait disparaître entre la relecture et l'écriture.
  it.each(RECEIPTS)(
    "does not recreate a $entity record cleared while the file is stored",
    async ({ entity, key, seed, records, remove }) => {
      await seed()
      const uploadUrl = await ticketUrl(uploadArgs(entity, key, "receipt"))
      mockedAdminR2Send().mockImplementationOnce(async () => {
        await remove()
        return {}
      })

      const result = await putTo(uploadUrl, pdfBytes())

      expect(result).toEqual(gone)
      expect(await records()).toEqual([])
      expect(uploadedKeys()).toHaveLength(1)
      expect(deletedKeys()).toEqual(uploadedKeys())
    },
  )

  it("removes the object of an invoice deleted while the file is stored", async () => {
    const id = await seedInvoiceOnly()
    const uploadUrl = await ticketUrl(invoiceArgs(id))
    mockedAdminR2Send().mockImplementationOnce(async () => {
      await prisma.invoice.delete({ where: { id } })
      return {}
    })

    const result = await putTo(uploadUrl, pdfBytes())

    expect(result).toEqual(gone)
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })
})
