import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import { isoDayToDate } from "@/lib/date-time"
import { expenseIdSchema } from "@/lib/ids"
import { adminR2 } from "@/lib/r2"
import type { PurchaseCreateInput } from "@/lib/schemas/purchase"
import { findVatDeclarationsForAdmin } from "@/server/queries/comptabilite"
import { lockRow } from "@/server/record-version"
import { JANUARY_RETURN } from "@/testing/comptabilite"
import { declareJanuary } from "@/testing/declarations"
import { pdfFile } from "@/testing/files"
import {
  holdWrite,
  prisma,
  resetDatabase,
  seedExpense,
  seedMonthlyVatPublisher,
  seedPurchase,
  storedPurchase,
  storedRecordVersion,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"
import { deletedKeys, uploadedKeys } from "@/testing/upload"

import { createPurchase, deletePurchase, updatePurchase } from "./purchases"

const PURCHASES_KEY = /^freelance\/comptabilite\/achats\/.+\.pdf$/
const PREVIOUS_KEY = "freelance/comptabilite/achats/old.pdf"
// Postérieur aux paiements des tests.
const NOW = new Date("2027-03-15T12:00:00Z")

const pdf = (name = "facture.pdf") => pdfFile(name)

function createInput(overrides: Partial<PurchaseCreateInput> = {}): PurchaseCreateInput {
  return {
    label: "Écran 27 pouces",
    supplier: "Acme Store",
    invoiceNumber: "AS-1",
    category: "MATERIEL",
    vatKind: "FACTUREE",
    htCents: 100000,
    vatCents: 20000,
    professionalShare: 100,
    issuedOn: isoDayToDate("2027-01-12"),
    paidOn: isoDayToDate("2027-01-12"),
    notes: null,
    expenseId: null,
    ...overrides,
  }
}

const seedStoredPdfPurchase = () =>
  seedPurchase({ invoiceNumber: "AS-1", fileKey: PREVIOUS_KEY, fileName: "old.pdf", size: 10 })

const storedVersion = (id: string) => storedRecordVersion(storedPurchase(id))

// La première déclaration de janvier rattache son achat, ce qui en change la version.
async function seedDeclaredJanuary() {
  await seedMonthlyVatPublisher()
  await declareJanuary(NOW, isoDayToDate("2027-02-10"))
}

beforeEach(async () => {
  await resetDatabase(ACCOUNTING_TEST_TABLES)
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
})

describe("createPurchase", () => {
  it("creates a purchase with its file", async () => {
    const result = await createPurchase(createInput(), pdf("ecran.pdf"), NOW)

    const stored = await prisma.purchase.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({ supplier: "Acme Store", fileName: "ecran.pdf" })
    expect(stored.fileKey).toMatch(PURCHASES_KEY)
    expect(uploadedKeys()).toEqual([stored.fileKey])
    expect(deletedKeys()).toEqual([])
  })

  it.each([
    ["the same supplier", "Acme Store"],
    ["the supplier in capitals", "ACME STORE"],
  ])("refuses an invoice already recorded for %s", async (_label, supplier) => {
    await seedPurchase({ invoiceNumber: "AS-1" })

    const result = await createPurchase(createInput({ supplier }), pdf(), NOW)

    expect(result).toEqual({ ok: false, error: { code: "invoice_taken" } })
    expect(await prisma.purchase.count()).toBe(1)
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  it("refuses a format out of the accepted ones without calling R2", async () => {
    const result = await createPurchase(createInput(), new File(["a;b"], "export.csv"), NOW)

    expect(result).toEqual({ ok: false, error: { code: "file_type_not_allowed" } })
    expect(adminR2.send).not.toHaveBeenCalled()
    expect(await prisma.purchase.count()).toBe(0)
  })

  it("serializes two creations of the same invoice typed in another case", async () => {
    const held = await holdWrite(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('purchase:acme store:as-1'))`
      await tx.purchase.create({ data: createInput() })
    })

    const result = await held.resolveAfterCommit(
      createPurchase(createInput({ supplier: "ACME STORE" }), pdf(), NOW),
    )

    expect(result).toEqual({ ok: false, error: { code: "invoice_taken" } })
    expect(await prisma.purchase.count()).toBe(1)
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  // La recherche part en `ILIKE` : `_` et `\` ne doivent pas y jouer les jokers.
  it("accepts an invoice number whose underscore would match a recorded one", async () => {
    await seedPurchase({ invoiceNumber: "AS-1" })

    const result = await createPurchase(createInput({ invoiceNumber: "AS_1" }), null, NOW)

    expect(result).toMatchObject({ ok: true })
  })

  it.each(["AS_1", "AS\\1"])("refuses the invoice %s entered twice", async (invoiceNumber) => {
    await seedPurchase({ invoiceNumber })

    const result = await createPurchase(
      createInput({ invoiceNumber: invoiceNumber.toLowerCase() }),
      null,
      NOW,
    )

    expect(result).toEqual({ ok: false, error: { code: "invoice_taken" } })
  })

  it("refuses a future payment before any upload", async () => {
    const input = createInput({ paidOn: isoDayToDate("2027-03-16") })

    const result = await createPurchase(input, pdf(), NOW)

    expect(result).toEqual({ ok: false, error: { code: "paid_in_future" } })
    expect(await prisma.purchase.count()).toBe(0)
    expect(uploadedKeys()).toEqual([])
  })
})

describe("updatePurchase", () => {
  it("accepts a change of a purchase that keeps its invoice number", async () => {
    const id = await seedPurchase({ invoiceNumber: "AS-1" })

    const result = await updatePurchase(id, { supplier: "ACME STORE" }, null, NOW)

    expect(result).toEqual({ ok: true, value: { id, file: null } })
    expect((await storedPurchase(id)).supplier).toBe("ACME STORE")
  })

  it("refuses taking the invoice number of another purchase", async () => {
    await seedPurchase({ invoiceNumber: "AS-1" })
    const id = await seedPurchase({ invoiceNumber: "AS-2" })

    const result = await updatePurchase(id, { invoiceNumber: "as-1" }, null, NOW)

    expect(result).toEqual({ ok: false, error: { code: "invoice_taken" } })
    expect((await storedPurchase(id)).invoiceNumber).toBe("AS-2")
  })

  it("clears the VAT amount when the kind leaves FACTUREE", async () => {
    const id = await seedPurchase()

    await updatePurchase(id, { vatKind: "AUTOLIQUIDEE" }, null, NOW)

    expect(await storedPurchase(id)).toMatchObject({ vatKind: "AUTOLIQUIDEE", vatCents: null })
  })

  it.each([
    {
      change: "a move to FACTUREE without its amount",
      stored: { vatKind: "SANS_TVA", vatCents: null },
      patch: { vatKind: "FACTUREE" },
      code: "vat_required",
    },
    {
      change: "a VAT amount on a kind that carries none",
      stored: {},
      patch: { vatKind: "AUTOLIQUIDEE", vatCents: 100 },
      code: "vat_not_allowed",
    },
  ] as const)("refuses $change", async ({ stored, patch, code }) => {
    const id = await seedPurchase(stored)

    const result = await updatePurchase(id, patch, null, NOW)

    expect(result).toEqual({ ok: false, error: { code } })
  })

  it("checks the merged amounts of a patch", async () => {
    const id = await seedPurchase()

    const result = await updatePurchase(id, { htCents: 10000 }, null, NOW)

    expect(result).toEqual({ ok: false, error: { code: "vat_too_high" } })
    expect((await storedPurchase(id)).htCents).toBe(100000)
  })

  it("refuses a stale form", async () => {
    const id = await seedPurchase()
    const openedVersion = await storedVersion(id)
    await updatePurchase(id, { notes: "Première saisie" }, null, NOW, openedVersion)

    const result = await updatePurchase(id, { notes: "Seconde" }, null, NOW, openedVersion)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedPurchase(id)).notes).toBe("Première saisie")
  })

  it("refuses a form opened before the declaration", async () => {
    const id = await seedPurchase()
    const openedVersion = await storedVersion(id)
    await seedDeclaredJanuary()

    const result = await updatePurchase(id, { notes: "Note" }, null, NOW, openedVersion)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
  })

  it("replaces the file of an attached purchase without a drift", async () => {
    const id = await seedStoredPdfPurchase()
    await seedDeclaredJanuary()

    await updatePurchase(id, {}, pdf("new.pdf"), NOW)

    const { periods } = await findVatDeclarationsForAdmin(NOW)
    expect(periods.at(-1)).toMatchObject({
      periodStart: JANUARY_RETURN.periodStart,
      purchases: [{ id }],
      purchaseVatCents: 20000,
      drift: null,
    })
    expect((await storedPurchase(id)).fileName).toBe("new.pdf")
  })

  it("replaces the file, then deletes the old one", async () => {
    const id = await seedStoredPdfPurchase()

    const result = await updatePurchase(id, {}, pdf("new.pdf"), NOW)

    const stored = await storedPurchase(id)
    expect(result).toEqual({
      ok: true,
      value: { id, file: { fileKey: stored.fileKey, previousFileKey: PREVIOUS_KEY } },
    })
    expect(stored.fileKey).toMatch(PURCHASES_KEY)
    expect(uploadedKeys()).toEqual([stored.fileKey])
    expect(deletedKeys()).toEqual([PREVIOUS_KEY])
  })
})

describe("budget line of a purchase", () => {
  it("ties a purchase to a professional expense", async () => {
    const expenseId = await seedExpense()
    const id = await seedPurchase()

    const result = await updatePurchase(id, { expenseId }, null, NOW)

    expect(result.ok).toBe(true)
    expect(await storedPurchase(id)).toMatchObject({ expenseId })
  })

  it("unties it", async () => {
    const expenseId = await seedExpense()
    const id = await seedPurchase({ expenseId })

    await updatePurchase(id, { expenseId: null }, null, NOW)

    expect(await storedPurchase(id)).toMatchObject({ expenseId: null })
  })

  it("refuses a personal expense as a budget line", async () => {
    const expenseId = await seedExpense({ usage: "PERSO" })

    const result = await createPurchase(createInput({ expenseId }), null, NOW)

    expect(result).toEqual({ ok: false, error: { code: "expense_not_professional" } })
    expect(await prisma.purchase.count()).toBe(0)
  })

  it("refuses a line that turns personal while the purchase is being created", async () => {
    const expenseId = await seedExpense()
    const held = await holdWrite(async (tx) => {
      await lockRow(tx, "Expense", expenseId)
      await tx.expense.update({ where: { id: expenseId }, data: { usage: "PERSO" } })
    })

    const result = await held.resolveAfterCommit(
      createPurchase(createInput({ expenseId }), null, NOW),
    )

    expect(result).toEqual({ ok: false, error: { code: "expense_not_professional" } })
    expect(await prisma.purchase.count()).toBe(0)
  })

  it("keeps the line through a patch that says nothing about it", async () => {
    const expenseId = await seedExpense()
    const id = await seedPurchase({ expenseId })

    await updatePurchase(id, { notes: "Note" }, null, NOW)

    expect(await storedPurchase(id)).toMatchObject({ expenseId, notes: "Note" })
  })

  it.each([
    {
      line: "a personal expense",
      seedLine: () => seedExpense({ usage: "PERSO" }),
      code: "expense_not_professional",
    },
    {
      line: "an expense that does not exist",
      seedLine: () => Promise.resolve(expenseIdSchema.parse("missing")),
      code: "expense_not_found",
    },
  ])("refuses a change that ties a purchase to $line", async ({ seedLine, code }) => {
    const expenseId = await seedLine()
    const id = await seedPurchase()

    const result = await updatePurchase(id, { expenseId }, null, NOW)

    expect(result).toEqual({ ok: false, error: { code } })
    expect(await storedPurchase(id)).toMatchObject({ expenseId: null })
  })

  it("keeps the line of an ended expense through a change", async () => {
    const expenseId = await seedExpense({ endsOn: isoDayToDate("2027-02-28") })
    const id = await seedPurchase({ expenseId })

    const result = await updatePurchase(id, { expenseId, notes: "Note" }, null, NOW)

    expect(result).toEqual({ ok: true, value: { id, file: null } })
    expect(await storedPurchase(id)).toMatchObject({ expenseId, notes: "Note" })
  })
})

describe("deletePurchase", () => {
  it("deletes a purchase with its file", async () => {
    const id = await seedStoredPdfPurchase()

    const result = await deletePurchase(id)

    expect(result).toEqual({ ok: true, value: { removedFile: PREVIOUS_KEY } })
    expect(await prisma.purchase.count()).toBe(0)
    expect(deletedKeys()).toEqual([PREVIOUS_KEY])
  })

  it("refuses a delete decided before the declaration", async () => {
    const id = await seedStoredPdfPurchase()
    const readVersion = await storedVersion(id)
    await seedDeclaredJanuary()

    const result = await deletePurchase(id, readVersion)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await prisma.purchase.count()).toBe(1)
    expect(deletedKeys()).toEqual([])
  })
})
