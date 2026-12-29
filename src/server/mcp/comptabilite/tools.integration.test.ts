import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

const { childLog } = vi.hoisted(() => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  // Même espion à chaque niveau : mcpLoggerFor enchaîne .child({ domain, keyId }) sur le logger de la requête
  log.child.mockReturnValue(log)
  return { childLog: log }
})
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => childLog), warn: vi.fn() } }))
vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { ACCOUNTING_ENTITIES } from "@/lib/comptabilite/record-links"
import { isoDayToDate } from "@/lib/date-time"
import { adminR2 } from "@/lib/r2"
import { ASSISTANT_ENTITIES } from "@/lib/schemas/assistant"
import { deleteArgs, jsonOf, MISSING_ID, setupMcpSession, textOf } from "@/testing/mcp"
import {
  holdWrite,
  invoiceOfRank,
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedActivityReport,
  seedExpense,
  seedFebruaryReturn,
  seedMonthlyVatPublisher,
  seedPublisher,
  seedPurchase,
  seedReportedMission,
  storedPurchase,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"
import { deletedKeys } from "@/testing/upload"

import { COMPTABILITE_ENTITY_NAMES } from "./registry"

const { call, client } = setupMcpSession("comptabilite")

beforeEach(async () => {
  // Statuts des factures et refus d'un paiement futur dépendent du jour.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-04-10T10:00:00Z") })
  await resetDatabase([...ACCOUNTING_TEST_TABLES, "McpUploadTicket"])
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
})

afterEach(() => {
  vi.useRealTimers()
})

const createInvoiceCall = (data: Record<string, unknown>) =>
  call("comptabilite_create", {
    entity: "invoice",
    data: { number: "F202701-1", issuedOn: "2027-01-31", vatRate: 20, ...data },
  })

const storedInvoices = () => prisma.invoice.findMany()

describe("invoice", () => {
  it("creates an invoice from a report with its defaults", async () => {
    const { globex, reportId } = await seedReportedMission()

    const result = await createInvoiceCall({ activityReportId: reportId, vatRate: 20 })

    const [stored] = await storedInvoices()
    expect(jsonOf(result)).toEqual({ id: stored?.id })
    expect(stored).toMatchObject({
      unit: "JOUR",
      quantity: 19.5,
      dailyRate: 600,
      vatRateBp: 2000,
      vatBaseCents: null,
      paidOn: null,
      contractorId: globex,
    })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it.each([
    [
      "a taxable base given in euros to the cent",
      { vatRate: 8.5, vatBase: 5000.55 },
      { vatRateBp: 850, vatBaseCents: 500055 },
    ],
    ["no VAT when the agent says so", { vatRate: null }, { vatRateBp: null }],
  ])("stores %s", async (_label, fields, expected) => {
    const { reportId } = await seedReportedMission()

    await createInvoiceCall({ activityReportId: reportId, ...fields })

    expect(await storedInvoices()).toMatchObject([expected])
  })

  it.each([
    ["a VAT rate given in basis points", { vatRate: 2000 }, "percentage"],
    ["a VAT rate with three decimals", { vatRate: 5.555 }, "two decimals"],
    ["a taxable base with three decimals", { vatRate: 20, vatBase: 100.005 }, "two decimals"],
    ["a quantity with three decimals", { quantity: 1.125 }, "two decimals"],
  ])("refuses %s", async (_label, fields, message) => {
    const { reportId } = await seedReportedMission()

    const result = await createInvoiceCall({ activityReportId: reportId, ...fields })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(message)
    expect(await storedInvoices()).toEqual([])
  })

  // `undefined` disparaît du JSON envoyé : l'agent a oublié le champ.
  it("refuses a creation without its VAT rate", async () => {
    const { reportId } = await seedReportedMission()

    const result = await createInvoiceCall({ activityReportId: reportId, vatRate: undefined })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("data.vatRate")
    expect(await storedInvoices()).toEqual([])
  })

  it.each([
    [
      "an hourly invoice without its hours",
      19.5,
      { unit: "HEURE" },
      "hours printed on the invoice",
    ],
    ["a report without a worked day", 0, {}, "Do not invent a quantity"],
  ])("says what to do for %s", async (_label, workedDays, fields, message) => {
    const { reportId } = await seedReportedMission()
    await prisma.activityReport.update({ where: { id: reportId }, data: { workedDays } })

    const result = await createInvoiceCall({ activityReportId: reportId, ...fields })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(message)
    expect(await storedInvoices()).toEqual([])
  })

  it("asks for the quantity of a new unit", async () => {
    const { invoice } = await seedReportedMission()
    const id = await invoice()

    const result = await call("comptabilite_update", {
      entity: "invoice",
      id,
      fields: { unit: "HEURE" },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("with the new unit")
  })

  it("returns domain refusals as tool errors", async () => {
    const { opportunityId, phaseId, reportId, invoice } = await seedReportedMission()
    await invoice(invoiceOfRank(2))
    const marchReportId = await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-03-01"),
    })

    const numberTaken = await createInvoiceCall({
      activityReportId: reportId,
      number: "F202702-2",
      issuedOn: "2027-02-05",
    })
    await createInvoiceCall({ activityReportId: reportId })
    const reportInvoiced = await createInvoiceCall({
      activityReportId: reportId,
      number: "F202701-3",
    })
    const issuedTooEarly = await createInvoiceCall({ activityReportId: marchReportId })
    const badNumber = await createInvoiceCall({
      activityReportId: marchReportId,
      number: "F202701-01",
    })

    expect(numberTaken.isError).toBe(true)
    expect(textOf(numberTaken)).toContain("number_taken")
    expect(textOf(numberTaken)).toContain("comptabilite_search")
    expect(reportInvoiced.isError).toBe(true)
    expect(textOf(reportInvoiced)).toContain("invoice_exists")
    expect(textOf(reportInvoiced)).toContain("comptabilite_update")
    expect(issuedTooEarly.isError).toBe(true)
    expect(textOf(issuedTooEarly)).toContain("issued_before_month")
    expect(textOf(issuedTooEarly)).toContain("activityReportId")
    expect(badNumber.isError).toBe(true)
    expect(textOf(badNumber)).toContain("from 1 to 9999 without a leading zero")
  })

  it("searches invoices by number, contractor and final client", async () => {
    const { invoice } = await seedReportedMission()
    const id = await invoice()

    const results = await Promise.all(
      ["f202701", "globex", "acme", "initech"].map((query) =>
        call("comptabilite_search", { query }),
      ),
    )

    const hit = { entity: "invoice", id, label: "F202701-1", hint: "Globex · Acme · 2027-01" }
    expect(results.map(jsonOf)).toEqual([
      { results: [hit] },
      { results: [hit] },
      { results: [hit] },
      { results: [] },
    ])
  })

  it("fetches an invoice with its amounts and parties", async () => {
    const { globex, opportunityId, phaseId, invoice } = await seedReportedMission()
    await seedAccountingRate({ microCeilingCents: 8_360_000 })
    const id = await invoice({ notes: "Virement attendu" })

    const result = await call("comptabilite_fetch", { entity: "invoice", id })

    expect(jsonOf(result)).toMatchObject({
      id,
      number: "F202701-1",
      missionId: opportunityId,
      month: "2027-01",
      issuedOn: "2027-01-31",
      dueOn: "2027-03-02",
      paidOn: null,
      status: "EN_RETARD",
      unit: "JOUR",
      quantity: 19.5,
      dailyRate: 600,
      hourlyRate: null,
      vatRate: 20,
      vatBase: null,
      amounts: {
        ht: 11700,
        vat: 2340,
        ttc: 14040,
        deductions: {
          kind: "computed",
          contributions: 3019,
          netAfterContributions: 8681,
          taxProvision: 1170,
          net: 7511,
        },
      },
      appliedRate: {
        validFrom: "2027-01-01",
        contributionRate: 25.8,
        withAcre: false,
        taxProvisionRate: 10,
      },
      contractor: { id: globex, name: "Globex" },
      client: { name: "Acme" },
      phase: { id: phaseId, label: "BDC T1" },
      notes: "Virement attendu",
      fileName: null,
    })
    expect(textOf(result)).not.toContain("fileKey")
    expect(textOf(result)).not.toContain("version")
    expect(textOf(result)).not.toContain("microCeiling")
  })

  it("says that the contribution rate is missing instead of giving an amount", async () => {
    const { invoice } = await seedReportedMission()
    const id = await invoice()

    const fetched = await call("comptabilite_fetch", { entity: "invoice", id })
    const listed = await call("comptabilite_query", { entity: "invoice" })

    const amounts = { ht: 11700, deductions: { kind: "rate_missing" } }
    expect(jsonOf(fetched)).toMatchObject({ amounts, appliedRate: null })
    expect(jsonOf(listed)).toMatchObject({ rows: [{ amounts }] })
    expect(textOf(fetched)).not.toContain("contributions")
  })

  it.each([
    ["unpaid invoices of a year", () => ({ year: 2027, unpaid: true }), ["F202701-1"]],
    ["paid invoices", () => ({ unpaid: false }), ["F202702-2"]],
    ["a year, read on the invoiced month", () => ({ year: 2026 }), ["F202701-3"]],
    ["a status", () => ({ status: "EN_RETARD" }), ["F202701-1", "F202701-3"]],
    [
      "the invoices of a mission",
      (missionId: string) => ({ missionId }),
      ["F202701-1", "F202702-2", "F202701-3"],
    ],
    ["another mission", () => ({ missionId: "0193c0de-0000-7000-8000-000000000001" }), []],
  ])("queries %s", async (_label, filtersOf, numbers) => {
    const { opportunityId, invoice } = await seedReportedMission()
    await invoice()
    await invoice({ ...invoiceOfRank(2), paidOn: isoDayToDate("2027-03-01") })
    // Prestation de décembre 2026, émise en 2027
    await invoice({
      month: isoDayToDate("2026-12-01"),
      number: "F202701-3",
      issuedOn: isoDayToDate("2027-01-05"),
    })

    const result = await call("comptabilite_query", {
      entity: "invoice",
      filters: filtersOf(opportunityId),
    })

    expect(jsonOf(result)).toMatchObject({
      rows: numbers.map((number) => ({ number })),
      total: numbers.length,
    })
  })

  it("names the gaps in the numbering of all invoices, whatever the filter and the page", async () => {
    const { invoice } = await seedReportedMission()
    await invoice()
    await invoice({ ...invoiceOfRank(2), paidOn: isoDayToDate("2027-03-01") })
    await invoice(invoiceOfRank(4))

    const result = await call("comptabilite_query", {
      entity: "invoice",
      filters: { unpaid: false },
      limit: 1,
    })

    expect(jsonOf(result)).toMatchObject({
      rows: [{ number: "F202702-2" }],
      total: 1,
      missingRanks: [3],
    })
  })

  it("updates an invoice by patch, null clearing a field", async () => {
    const { invoice } = await seedReportedMission()
    const id = await invoice({ notes: "Relance à faire" })

    const result = await call("comptabilite_update", {
      entity: "invoice",
      id,
      fields: { paidOn: "2027-03-02", notes: null, vatBase: 5000.55 },
    })

    expect(jsonOf(result)).toEqual({ id })
    expect(await storedInvoices()).toMatchObject([
      {
        paidOn: isoDayToDate("2027-03-02"),
        notes: null,
        vatBaseCents: 500055,
        vatRateBp: 2000,
        quantity: 19.5,
      },
    ])
  })

  it("deletes an invoice by its exact number only", async () => {
    const { invoice } = await seedReportedMission()
    const fileKey = "freelance/comptabilite/factures/facture-fictive.pdf"
    const id = await invoice({ fileKey, fileName: "F202701-1.pdf", size: 1024 })

    const refused = await call("comptabilite_delete", deleteArgs("invoice", id, "F202701-9"))
    const stillThere = await storedInvoices()
    const deleted = await call("comptabilite_delete", deleteArgs("invoice", id, "F202701-1"))

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain('"F202701-1"')
    expect(stillThere).toHaveLength(1)
    expect(jsonOf(deleted)).toEqual({
      deleted: { entity: "invoice", id, label: "F202701-1" },
      cascade: [{ entity: "file", ids: [fileKey] }],
    })
    expect(await storedInvoices()).toEqual([])
    expect(deletedKeys()).toEqual([fileKey])
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })
})

const purchaseData = {
  label: "Écran 27 pouces",
  supplier: "Acme Store",
  invoiceNumber: "AC-2027-001",
  category: "MATERIEL",
  vatKind: "FACTUREE",
  ht: 1000,
  vat: 200,
  issuedOn: "2027-02-12",
  paidOn: "2027-02-12",
}

const createPurchaseCall = (data: Record<string, unknown> = {}) =>
  call("comptabilite_create", { entity: "purchase", data: { ...purchaseData, ...data } })

const updatePurchaseCall = (id: string, fields: Record<string, unknown>) =>
  call("comptabilite_update", { entity: "purchase", id, fields })

const fetchPurchaseCall = (id: string) => call("comptabilite_fetch", { entity: "purchase", id })

const removePurchaseCall = (id: string, label = "Écran 27 pouces") =>
  call("comptabilite_delete", deleteArgs("purchase", id, label))

const seedDeclaredReturn = () => seedFebruaryReturn({ declaredOn: isoDayToDate("2027-03-05") })

describe("purchase", () => {
  it("creates, finds, reads, updates and deletes a purchase", async () => {
    await seedMonthlyVatPublisher()
    await seedPurchase({
      label: "Billet de train",
      supplier: "Globex Cloud",
      category: "TRANSPORT",
    })

    const created = await createPurchaseCall()
    const { id } = z.object({ id: z.string() }).parse(jsonOf(created))
    const byName = await call("comptabilite_search", { query: "acme", entities: ["purchase"] })
    const byNumber = await call("comptabilite_search", { query: "AC-2027", entities: ["purchase"] })
    const fetched = await fetchPurchaseCall(id)
    const listed = await call("comptabilite_query", {
      entity: "purchase",
      filters: { status: "SANS_FACTURE", category: "MATERIEL", year: 2027 },
    })
    const otherYear = await call("comptabilite_query", {
      entity: "purchase",
      filters: { year: 2026 },
    })
    const updated = await updatePurchaseCall(id, {
      vatKind: "AUTOLIQUIDEE",
      professionalShare: 60,
      invoiceNumber: null,
    })
    const stored = await storedPurchase(id)
    const deleted = await removePurchaseCall(id)

    const hit = {
      entity: "purchase",
      id,
      label: "Écran 27 pouces",
      hint: "Acme Store · AC-2027-001 · 2027-02-12",
    }
    expect(jsonOf(byName)).toEqual({ results: [hit] })
    expect(jsonOf(byNumber)).toEqual({ results: [hit] })
    const summary = {
      id,
      label: "Écran 27 pouces",
      supplier: "Acme Store",
      invoiceNumber: "AC-2027-001",
      category: "MATERIEL",
      vatKind: "FACTUREE",
      ht: 1000,
      vat: 200,
      ttc: 1200,
      professionalShare: 100,
      recoverable: 0,
      awaited: 200,
      status: "SANS_FACTURE",
      attached: false,
      issuedOn: "2027-02-12",
      paidOn: "2027-02-12",
      vatPeriod: null,
      expenseId: null,
    }
    expect(jsonOf(fetched)).toEqual({ ...summary, notes: null, fileName: null })
    expect(jsonOf(listed)).toEqual({ rows: [summary], total: 1 })
    expect(jsonOf(otherYear)).toEqual({ rows: [], total: 0 })
    expect(jsonOf(updated)).toEqual({ id })
    expect(stored).toMatchObject({
      vatKind: "AUTOLIQUIDEE",
      htCents: 100000,
      vatCents: null,
      professionalShare: 60,
      invoiceNumber: null,
    })
    expect(jsonOf(deleted)).toEqual({
      deleted: { entity: "purchase", id, label: "Écran 27 pouces" },
      cascade: [],
    })
    expect(await prisma.purchase.count()).toBe(1)
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("returns the budget line id without its name", async () => {
    const expenseId = await seedExpense({ name: "Abonnement Initech Énergie" })
    const id = await seedPurchase({ expenseId })

    const fetched = await fetchPurchaseCall(id)

    expect(jsonOf(fetched)).toMatchObject({ id, expenseId })
    expect(textOf(fetched)).not.toContain("Abonnement Initech Énergie")
  })

  it("links a purchase to a professional budget line", async () => {
    const expenseId = await seedExpense()
    const id = await seedPurchase()

    const result = await updatePurchaseCall(id, { expenseId })

    expect(jsonOf(result)).toEqual({ id })
    expect(await storedPurchase(id)).toMatchObject({ expenseId })
  })

  it("creates a purchase on a professional budget line", async () => {
    const expenseId = await seedExpense()

    await createPurchaseCall({ expenseId })

    expect(await prisma.purchase.findMany()).toMatchObject([{ expenseId }])
  })

  it("refuses a personal budget line", async () => {
    const expenseId = await seedExpense({ usage: "PERSO" })
    const id = await seedPurchase()

    const result = await updatePurchaseCall(id, { expenseId })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("expense_not_professional")
    expect(textOf(result)).toContain("usage PRO")
    expect(await storedPurchase(id)).toMatchObject({ expenseId: null })
  })

  it("refuses an unknown budget line", async () => {
    const result = await createPurchaseCall({ expenseId: MISSING_ID })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("expense_not_found")
    expect(textOf(result)).toContain("finances_search")
    expect(await prisma.purchase.count()).toBe(0)
  })

  it("clears the budget line", async () => {
    const id = await seedPurchase({ expenseId: await seedExpense() })

    await updatePurchaseCall(id, { expenseId: null })

    expect(await storedPurchase(id)).toMatchObject({ expenseId: null })
  })

  it.each([
    ["a charged VAT without its amount", { vat: null }, "vat_required", "send vat"],
    [
      "an amount on a self-assessed purchase",
      { vatKind: "AUTOLIQUIDEE" },
      "vat_not_allowed",
      "leave vat out",
    ],
    [
      "an amount on a purchase without VAT",
      { vatKind: "SANS_TVA" },
      "vat_not_allowed",
      "leave vat out",
    ],
  ])("says how to correct %s", async (_label, fields, code, correction) => {
    const result = await createPurchaseCall(fields)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(code)
    expect(textOf(result)).toContain(correction)
    expect(await prisma.purchase.count()).toBe(0)
  })

  it("points an invoice already recorded to the search tool", async () => {
    await seedPurchase({ invoiceNumber: "AC-2027-001" })

    const result = await createPurchaseCall({ supplier: "ACME STORE" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("invoice_taken")
    expect(textOf(result)).toContain("comptabilite_search")
    expect(await prisma.purchase.count()).toBe(1)
  })

  it.each([
    ["a recovered purchase", "MATERIEL", "RECUPEREE"],
    ["a purchase read as not recoverable", "HOTEL", "NON_RECUPERABLE"],
  ] as const)(
    "neither deletes %s attached to a declaration nor clears its payment",
    async (_label, category, status) => {
      await seedMonthlyVatPublisher()
      const vatDeclarationId = await seedDeclaredReturn()
      const id = await seedPurchase({ category, vatDeclarationId })

      const fetched = await fetchPurchaseCall(id)
      const removed = await removePurchaseCall(id)
      const unpaid = await updatePurchaseCall(id, { paidOn: null })

      expect(jsonOf(fetched)).toMatchObject({ status, attached: true })
      for (const result of [removed, unpaid]) {
        expect(result.isError).toBe(true)
        expect(textOf(result)).toContain("attached to a VAT declaration")
        expect(textOf(result)).toContain("only the owner")
      }
      expect(await storedPurchase(id)).toMatchObject({ paidOn: isoDayToDate("2027-01-12") })
    },
  )

  it("refuses to clear a payment when a declaration attaches the purchase meanwhile", async () => {
    await seedMonthlyVatPublisher()
    const vatDeclarationId = await seedDeclaredReturn()
    // Version antérieure : l'horloge figée du test rendrait sinon la même après le rattachement.
    const id = await seedPurchase({ updatedAt: new Date("2027-03-01T10:00:00Z") })
    const attachment = await holdWrite((tx) =>
      tx.purchase.updateMany({ where: { id }, data: { vatDeclarationId } }),
    )

    const unpaid = await attachment.resolveAfterCommit(updatePurchaseCall(id, { paidOn: null }))

    expect(unpaid.isError).toBe(true)
    expect(textOf(unpaid)).toContain("changed in the meantime")
    expect(await storedPurchase(id)).toMatchObject({ paidOn: isoDayToDate("2027-01-12") })
  })

  it("clears the payment of a free purchase then deletes it with its invoice", async () => {
    const fileKey = "freelance/comptabilite/achats/facture-fictive.pdf"
    const id = await seedPurchase({ fileKey })

    const unpaid = await updatePurchaseCall(id, { paidOn: null })
    const stored = await storedPurchase(id)
    const deleted = await removePurchaseCall(id)

    expect(jsonOf(unpaid)).toEqual({ id })
    expect(stored.paidOn).toBeNull()
    expect(jsonOf(deleted)).toMatchObject({ cascade: [{ entity: "file", ids: [fileKey] }] })
    expect(await prisma.purchase.count()).toBe(0)
    expect(deletedKeys()).toEqual([fileKey])
  })
})

const rateData = {
  validFrom: "2027-01-01",
  contributionRate: 25.8,
  withAcre: false,
  taxProvisionRate: 10,
}

const createRateCall = (data: Record<string, unknown> = {}) =>
  call("comptabilite_create", { entity: "accounting-rate", data: { ...rateData, ...data } })

describe("accounting-rate", () => {
  it("reads and writes accounting rates but never deletes them", async () => {
    await seedPublisher()

    const created = await createRateCall()
    const { id } = z.object({ id: z.string() }).parse(jsonOf(created))
    const updated = await call("comptabilite_update", {
      entity: "accounting-rate",
      id,
      fields: { contributionRate: 12.9, withAcre: true },
    })
    const fetched = await call("comptabilite_fetch", { entity: "accounting-rate", id })
    const listed = await call("comptabilite_query", { entity: "accounting-rate" })
    const { tools } = await client().listTools()

    const rate = {
      id,
      validFrom: "2027-01-01",
      contributionRate: 12.9,
      withAcre: true,
      taxProvisionRate: 10,
      microCeiling: null,
    }
    expect(jsonOf(updated)).toEqual({ id })
    expect(jsonOf(fetched)).toEqual(rate)
    expect(jsonOf(listed)).toEqual({ rows: [rate], total: 1 })
    expect(await prisma.accountingRate.findMany()).toMatchObject([
      { contributionRateBp: 1290, withAcre: true, taxProvisionRateBp: 1000 },
    ])
    const refreshed = vi.mocked(revalidatePath).mock.calls.map(([path]) => path)
    expect(refreshed.filter((path) => path === ADMIN_ROOT)).toHaveLength(2)
    const deleteTool = tools.find(({ name }) => name === "comptabilite_delete")
    expect(deleteTool?.inputSchema).toMatchObject({
      properties: {
        entity: { enum: ["invoice", "purchase", "urssaf-declaration", "vat-declaration"] },
      },
    })
  })

  it.each([
    ["contributionRate", 2580],
    ["taxProvisionRate", 1000],
  ])("refuses a %s given in basis points", async (field, value) => {
    await seedPublisher()

    const result = await createRateCall({ [field]: value })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("percentage")
    expect(await prisma.accountingRate.count()).toBe(0)
  })

  it("stores and reads back a micro ceiling with a rate", async () => {
    await seedPublisher()

    const created = await createRateCall({ microCeiling: 83600 })
    const { id } = z.object({ id: z.string() }).parse(jsonOf(created))
    const fetched = await call("comptabilite_fetch", { entity: "accounting-rate", id })

    expect(jsonOf(fetched)).toMatchObject({ microCeiling: 83600 })
    expect(await prisma.accountingRate.findMany()).toMatchObject([{ microCeilingCents: 8_360_000 }])
  })

  it("clears a ceiling", async () => {
    const id = await seedAccountingRate({ microCeilingCents: 8_360_000 })

    const result = await call("comptabilite_update", {
      entity: "accounting-rate",
      id,
      fields: { microCeiling: null },
    })

    expect(jsonOf(result)).toEqual({ id })
    expect(await prisma.accountingRate.findMany()).toMatchObject([{ microCeilingCents: null }])
  })

  it.each([0, 83600.5])("refuses a micro ceiling of %s", async (microCeiling) => {
    await seedPublisher()

    const result = await createRateCall({ microCeiling })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("whole number of euros")
    expect(await prisma.accountingRate.count()).toBe(0)
  })

  it("points an unknown rate to the list of rates", async () => {
    const result = await call("comptabilite_update", {
      entity: "accounting-rate",
      id: MISSING_ID,
      fields: { withAcre: true },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe(
      "No accounting rate has this id (not_found). List the rates with comptabilite_query (entity accounting-rate), then call the tool again.",
    )
  })

  it("returns domain refusals as tool errors", async () => {
    const withoutPublisher = await createRateCall()

    await seedAccountingRate()
    const dateTaken = await createRateCall()

    expect(withoutPublisher.isError).toBe(true)
    expect(textOf(withoutPublisher)).toContain("publisher_not_found")
    expect(dateTaken.isError).toBe(true)
    expect(textOf(dateTaken)).toContain("rate_date_taken")
  })
})

describe("comptabilite tools list", () => {
  it("opens every accounting entity from the thread", () => {
    expect([...COMPTABILITE_ENTITY_NAMES].sort()).toEqual([...ACCOUNTING_ENTITIES].sort())
  })

  it("publishes every accounting entity to the assistant", () => {
    const publishable: readonly string[] = ASSISTANT_ENTITIES

    expect(COMPTABILITE_ENTITY_NAMES.filter((name) => !publishable.includes(name))).toEqual([])
  })

  it("matches the tools list snapshot", async () => {
    const { tools } = await client().listTools()

    const contract = tools.map(({ name, title, description, inputSchema, annotations }) => ({
      name,
      title,
      description,
      inputSchema,
      annotations,
    }))
    await expect(JSON.stringify(contract, null, 2) + "\n").toMatchFileSnapshot(
      "./tools-list.snapshot.json",
    )
  })
})
