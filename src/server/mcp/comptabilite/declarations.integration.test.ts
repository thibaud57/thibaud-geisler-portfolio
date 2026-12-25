import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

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

import { isoDayToDate } from "@/lib/date-time"
import { adminR2 } from "@/lib/r2"
import { deleteArgs, jsonOf, setupMcpSession, textOf } from "@/testing/mcp"
import {
  FEBRUARY,
  FEBRUARY_RETURN,
  JULY_DEPOSIT,
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedFebruaryPayments,
  seedFebruaryReturn,
  seedJulyDeposit,
  seedMonthlyVatPublisher,
  seedPublisher,
  seedPurchase,
  seedSelfAssessedPurchase,
  seedUrssafDeclaration,
  seedVatDeclaration,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"
import { deletedKeys } from "@/testing/upload"

const { call } = setupMcpSession("comptabilite")

beforeEach(async () => {
  // Les périodes déclarables et le retard dépendent du jour.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-04-10T10:00:00Z") })
  await resetDatabase(ACCOUNTING_TEST_TABLES)
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
})

afterEach(() => {
  vi.useRealTimers()
})

const RECEIPT_KEY = "freelance/comptabilite/declarations/accuse-fictif.pdf"
const receipt = { fileKey: RECEIPT_KEY, fileName: "accuse.pdf", size: 1024 }

const update = (entity: string, id: string, fields: Record<string, unknown>) =>
  call("comptabilite_update", { entity, id, fields })

const fetchPeriod = (entity: string, id: string) => call("comptabilite_fetch", { entity, id })

const queryPeriods = (entity: string, filters?: Record<string, unknown>) =>
  call("comptabilite_query", { entity, filters })

const remove = (entity: string, id: string, label: string) =>
  call("comptabilite_delete", deleteArgs(entity, id, label))

const storedUrssaf = () => prisma.urssafDeclaration.findMany()
const storedVat = () => prisma.vatDeclaration.findMany()

const storedCounts = () =>
  Promise.all([prisma.urssafDeclaration.count(), prisma.vatDeclaration.count()])

const DEBITED = {
  declaredOn: isoDayToDate("2027-03-05"),
  debitedOn: isoDayToDate("2027-03-31"),
}

const seedDebitedUrssaf = () => seedUrssafDeclaration(DEBITED)

const seedDebitedReturn = () => seedFebruaryReturn(DEBITED)

describe("declaration periods", () => {
  it.each([
    ["urssaf-declaration", FEBRUARY, "février 2027", seedDebitedUrssaf, storedUrssaf],
    ["vat-declaration", FEBRUARY_RETURN, "Février 2027", seedDebitedReturn, storedVat],
  ])("refuses to delete a debited %s", async (entity, id, label, seedDebited, stored) => {
    await seedMonthlyVatPublisher()
    await seedDebited()

    const result = await remove(entity, id, label)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("only the owner")
    expect(await stored()).toHaveLength(1)
  })

  it.each([
    ["urssaf-declaration", FEBRUARY, seedDebitedUrssaf, storedUrssaf],
    ["vat-declaration", FEBRUARY_RETURN, seedDebitedReturn, storedVat],
  ])(
    "lets an agent move the debit day of a debited %s but not clear it",
    async (entity, id, seedDebited, stored) => {
      await seedMonthlyVatPublisher()
      await seedDebited()

      const cleared = await update(entity, id, { debitedOn: null })
      const clearedWithDeclaration = await update(entity, id, {
        declaredOn: null,
        debitedOn: null,
      })
      const untouched = await stored()
      const moved = await update(entity, id, { debitedOn: "2027-04-01" })

      for (const result of [cleared, clearedWithDeclaration]) {
        expect(result.isError).toBe(true)
        expect(textOf(result)).toContain("only the owner")
      }
      expect(untouched).toMatchObject([DEBITED])
      expect(jsonOf(moved)).toEqual({ id })
      expect(await stored()).toMatchObject([{ debitedOn: isoDayToDate("2027-04-01") }])
    },
  )

  it.each(["urssaf-declaration", "vat-declaration"])(
    "points a %s creation to the update tool",
    async (entity) => {
      await seedFebruaryPayments()
      await seedMonthlyVatPublisher()

      const result = await call("comptabilite_create", {
        entity,
        data: { declaredOn: "2027-04-08" },
      })

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("comptabilite_update")
      expect(textOf(result)).toContain("key of its period")
      expect(await storedCounts()).toEqual([0, 0])
    },
  )

  it.each([
    ["urssaf-declaration", "2027-02", "urssaf:YYYY-MM"],
    ["urssaf-declaration", "urssaf:2027-13", "urssaf:YYYY-MM"],
    ["urssaf-declaration", FEBRUARY_RETURN, "urssaf:YYYY-MM"],
    ["vat-declaration", FEBRUARY, "vat:<KIND>:YYYY-MM-DD"],
    ["vat-declaration", "vat:CA3:2027-02-01", "vat:<KIND>:YYYY-MM-DD"],
    ["vat-declaration", "vat:CA3_MENSUELLE:2027-02-31", "vat:<KIND>:YYYY-MM-DD"],
  ])("gives the key format of a %s for the id %s", async (entity, id, format) => {
    await seedFebruaryPayments()
    await seedMonthlyVatPublisher()

    const updated = await update(entity, id, { declaredOn: "2027-04-08" })
    const deleted = await remove(entity, id, "février 2027")
    const fetched = await fetchPeriod(entity, id)

    for (const result of [updated, deleted, fetched]) {
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain(format)
      expect(textOf(result)).toContain("comptabilite_query")
    }
    expect(await storedCounts()).toEqual([0, 0])
  })

  it.each([
    ["urssaf-declaration", FEBRUARY, "février 2027"],
    ["vat-declaration", FEBRUARY_RETURN, "Février 2027"],
  ])("has nothing to delete on a %s without a record", async (entity, id, label) => {
    await seedFebruaryPayments()
    await seedMonthlyVatPublisher()

    const result = await remove(entity, id, label)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("nothing to delete")
  })

  it.each([
    ["urssaf-declaration", FEBRUARY],
    ["vat-declaration", FEBRUARY_RETURN],
  ])("refuses a debit without a declaration on a %s", async (entity, id) => {
    await seedFebruaryPayments()
    await seedMonthlyVatPublisher()

    const result = await update(entity, id, { debitedOn: "2027-04-09" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("debit_without_declaration")
    expect(textOf(result)).toContain("declaredOn")
    expect(await storedCounts()).toEqual([0, 0])
  })
})

describe("urssaf-declaration", () => {
  it("lists URSSAF periods with their period ids", async () => {
    const { first, second } = await seedFebruaryPayments()
    await seedAccountingRate()

    const result = await queryPeriods("urssaf-declaration")

    expect(jsonOf(result)).toEqual({
      total: 2,
      rows: [
        {
          id: FEBRUARY,
          label: "février 2027",
          month: "2027-02",
          status: "A_DECLARER",
          overdue: true,
          dueOn: "2027-03-31",
          revenue: 23700,
          contributions: { kind: "computed", euros: 6115 },
          appliedRate: { contributionRate: 25.8, withAcre: false },
          invoices: [
            { id: first, number: "F202701-1" },
            { id: second, number: "F202702-2" },
          ],
          record: null,
          drift: null,
        },
        expect.objectContaining({ id: "urssaf:2027-03", overdue: false, revenue: 0 }),
      ],
    })
  })

  it.each([
    [{ status: "DECLAREE" }, [FEBRUARY]],
    [{ status: "A_DECLARER" }, ["urssaf:2027-03"]],
    [{ year: 2027 }, [FEBRUARY, "urssaf:2027-03"]],
    [{ year: 2026 }, []],
  ])("filters the periods on %o", async (filters, ids) => {
    await seedFebruaryPayments()
    await seedUrssafDeclaration({ declaredOn: isoDayToDate("2027-03-05") })

    const result = await queryPeriods("urssaf-declaration", filters)

    expect(jsonOf(result)).toMatchObject({ total: ids.length, rows: ids.map((id) => ({ id })) })
  })

  it("says that the contribution rate is missing instead of giving an amount", async () => {
    await seedFebruaryPayments()

    const result = await fetchPeriod("urssaf-declaration", FEBRUARY)

    expect(jsonOf(result)).toMatchObject({
      contributions: { kind: "rate_missing" },
      appliedRate: null,
    })
  })

  it("finds a period by its month", async () => {
    await seedFebruaryPayments()

    const result = await call("comptabilite_search", {
      query: "fevrier 2027",
      entities: ["urssaf-declaration"],
    })

    expect(jsonOf(result)).toEqual({
      results: [
        {
          entity: "urssaf-declaration",
          id: FEBRUARY,
          label: "février 2027",
          hint: "URSSAF · En retard",
        },
      ],
    })
  })

  it("creates then updates the record of a period by its id", async () => {
    await seedFebruaryPayments()
    await seedAccountingRate()

    const declared = await update("urssaf-declaration", FEBRUARY, { declaredOn: "2027-04-08" })
    const debited = await update("urssaf-declaration", FEBRUARY, {
      debitedOn: "2027-04-09",
      notes: "Accusé reçu",
    })
    const fetched = await fetchPeriod("urssaf-declaration", FEBRUARY)

    expect([jsonOf(declared), jsonOf(debited)]).toEqual([{ id: FEBRUARY }, { id: FEBRUARY }])
    expect(await storedUrssaf()).toMatchObject([
      {
        month: isoDayToDate("2027-02-01"),
        declaredOn: isoDayToDate("2027-04-08"),
        debitedOn: isoDayToDate("2027-04-09"),
        dueOn: isoDayToDate("2027-03-31"),
        declaredRevenueEuros: 23700,
        declaredContributionsEuros: 6115,
        notes: "Accusé reçu",
      },
    ])
    expect(jsonOf(fetched)).toMatchObject({
      id: FEBRUARY,
      status: "PRELEVEE",
      overdue: false,
      record: {
        declaredOn: "2027-04-08",
        debitedOn: "2027-04-09",
        notes: "Accusé reçu",
        fileName: null,
      },
    })
    expect(revalidatePath).toHaveBeenCalled()
  })

  it("keeps the declared amounts and shows what the payments give now", async () => {
    const { second } = await seedFebruaryPayments()
    await seedAccountingRate()
    await update("urssaf-declaration", FEBRUARY, { declaredOn: "2027-04-08" })
    await prisma.invoice.delete({ where: { id: second } })

    const result = await fetchPeriod("urssaf-declaration", FEBRUARY)

    expect(jsonOf(result)).toMatchObject({
      revenue: 23700,
      contributions: { kind: "computed", euros: 6115 },
      drift: { currentRevenue: 11700 },
    })
  })

  it("refuses an id outside the derived periods", async () => {
    await seedFebruaryPayments()

    const result = await update("urssaf-declaration", "urssaf:2027-05", {
      declaredOn: "2027-04-08",
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("period_not_found")
    expect(textOf(result)).toContain("comptabilite_query")
    expect(await storedUrssaf()).toEqual([])
  })

  it("clears a declared record by its period label only", async () => {
    await seedFebruaryPayments()
    await seedUrssafDeclaration({ declaredOn: isoDayToDate("2027-03-05"), ...receipt })

    const refused = await remove("urssaf-declaration", FEBRUARY, "Février 2027")
    const stillThere = await storedUrssaf()
    const deleted = await remove("urssaf-declaration", FEBRUARY, "février 2027")
    const fetched = await fetchPeriod("urssaf-declaration", FEBRUARY)

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain('"février 2027"')
    expect(stillThere).toHaveLength(1)
    expect(jsonOf(deleted)).toEqual({
      deleted: { entity: "urssaf-declaration", id: FEBRUARY, label: "février 2027" },
      cascade: [{ entity: "file", ids: [RECEIPT_KEY] }],
    })
    expect(await storedUrssaf()).toEqual([])
    expect(deletedKeys()).toEqual([RECEIPT_KEY])
    expect(jsonOf(fetched)).toMatchObject({ status: "A_DECLARER", record: null })
  })
})

describe("vat-declaration", () => {
  it("lists VAT periods with their period ids and amounts in euros", async () => {
    const { first, second } = await seedFebruaryPayments()
    await seedMonthlyVatPublisher()

    const result = await queryPeriods("vat-declaration")

    expect(jsonOf(result)).toEqual({
      total: 3,
      rows: [
        expect.objectContaining({ id: "vat:CA3_MENSUELLE:2027-01-01", label: "Janvier 2027" }),
        {
          id: FEBRUARY_RETURN,
          label: "Février 2027",
          kind: "CA3_MENSUELLE",
          periodStart: "2027-02-01",
          periodEnd: "2027-02-28",
          status: "A_DECLARER",
          overdue: false,
          dueOn: null,
          base: 23700,
          collected: 4740,
          selfAssessed: 0,
          selfAssessedBase: 0,
          purchaseVat: 0,
          equipmentVat: 0,
          lateVat: 0,
          otherDeductible: null,
          deductible: null,
          deposit: null,
          depositsImputed: 0,
          payable: 4740,
          invoices: [
            { id: first, number: "F202701-1" },
            { id: second, number: "F202702-2" },
          ],
          purchases: [],
          record: null,
          drift: null,
        },
        expect.objectContaining({ id: "vat:CA3_MENSUELLE:2027-03-01", label: "Mars 2027" }),
      ],
    })
  })

  it.each([
    [{ kind: "ACOMPTE_3514" }, [JULY_DEPOSIT]],
    [{ year: 2026 }, [JULY_DEPOSIT]],
    [{ status: "DECLAREE" }, []],
    [
      { kind: "CA3_MENSUELLE", year: 2027, status: "A_DECLARER" },
      ["vat:CA3_MENSUELLE:2027-01-01", FEBRUARY_RETURN, "vat:CA3_MENSUELLE:2027-03-01"],
    ],
  ])("filters the periods on %o", async (filters, ids) => {
    await seedMonthlyVatPublisher()
    await seedJulyDeposit(receipt)

    const result = await queryPeriods("vat-declaration", filters)

    expect(jsonOf(result)).toMatchObject({ total: ids.length, rows: ids.map((id) => ({ id })) })
  })

  it("finds a period by its label with its type as hint", async () => {
    await seedMonthlyVatPublisher()
    await seedJulyDeposit(receipt)

    const result = await call("comptabilite_search", {
      query: "juillet 2026",
      entities: ["vat-declaration"],
    })

    expect(jsonOf(result)).toEqual({
      results: [
        {
          entity: "vat-declaration",
          id: JULY_DEPOSIT,
          label: "Acompte juillet 2026",
          hint: "TVA · Acompte 3514 · À déclarer",
        },
      ],
    })
  })

  it("finds the VAT periods by the name of the tax", async () => {
    await seedMonthlyVatPublisher()

    const result = await call("comptabilite_search", { query: "TVA" })

    expect(jsonOf(result)).toMatchObject({
      results: expect.arrayContaining([
        expect.objectContaining({ entity: "vat-declaration", id: FEBRUARY_RETURN }),
      ]) as unknown,
    })
  })

  it("says that the VAT frequency is missing instead of listing nothing", async () => {
    await seedPublisher({
      vatLiableSince: isoDayToDate("2027-01-01"),
      vatRegime: "REEL_NORMAL",
      vatReturnFrequency: null,
    })

    const result = await queryPeriods("vat-declaration")

    expect(jsonOf(result)).toMatchObject({ rows: [], total: 0 })
    expect(textOf(result)).toContain("VAT return frequency is missing")
  })

  it("fetches a period with its purchases, self-assessed VAT and composed deductible", async () => {
    await seedFebruaryPayments()
    await seedMonthlyVatPublisher()
    await seedVatDeclaration({
      kind: "CA3_MENSUELLE",
      periodStart: isoDayToDate("2027-01-01"),
      periodEnd: isoDayToDate("2027-01-31"),
      declaredOn: isoDayToDate("2027-02-10"),
    })
    const late = await seedPurchase({
      label: "Formation",
      category: "FORMATION",
      htCents: 5000,
      vatCents: 1000,
    })
    const service = await seedSelfAssessedPurchase({ issuedOn: isoDayToDate("2027-02-05") })
    const screen = await seedPurchase({
      issuedOn: isoDayToDate("2027-02-10"),
      paidOn: isoDayToDate("2027-02-10"),
    })
    await update("vat-declaration", FEBRUARY_RETURN, { otherDeductible: 100 })

    const result = await fetchPeriod("vat-declaration", FEBRUARY_RETURN)

    expect(jsonOf(result)).toMatchObject({
      collected: 4740,
      selfAssessed: 21.6,
      selfAssessedBase: 108,
      purchaseVat: 231.6,
      equipmentVat: 200,
      lateVat: 10,
      otherDeductible: 100,
      deductible: 331.6,
      payable: 4430,
      purchases: [
        { id: late, label: "Formation" },
        { id: service, label: "Hébergement" },
        { id: screen, label: "Écran 27 pouces" },
      ],
    })
  })

  it("updates the deductible VAT of a CA3", async () => {
    await seedFebruaryPayments()
    await seedMonthlyVatPublisher()

    const result = await update("vat-declaration", FEBRUARY_RETURN, {
      otherDeductible: 1000.55,
      declaredOn: "2027-04-08",
    })
    const fetched = await fetchPeriod("vat-declaration", FEBRUARY_RETURN)

    expect(jsonOf(result)).toEqual({ id: FEBRUARY_RETURN })
    expect(await storedVat()).toMatchObject([
      {
        kind: "CA3_MENSUELLE",
        otherDeductibleCents: 100055,
        declaredBaseCents: 2370000,
        declaredCollectedCents: 474000,
      },
    ])
    expect(jsonOf(fetched)).toMatchObject({
      status: "DECLAREE",
      otherDeductible: 1000.55,
      payable: 3739.45,
    })
  })

  it("keeps the deductible a patch leaves out and clears it on null", async () => {
    await seedMonthlyVatPublisher()
    await update("vat-declaration", FEBRUARY_RETURN, { otherDeductible: 1000 })

    await update("vat-declaration", FEBRUARY_RETURN, { notes: "Accusé attendu" })
    const kept = await storedVat()
    await update("vat-declaration", FEBRUARY_RETURN, { otherDeductible: null })

    expect(kept).toMatchObject([{ otherDeductibleCents: 100000, notes: "Accusé attendu" }])
    expect(await storedVat()).toMatchObject([
      { otherDeductibleCents: null, notes: "Accusé attendu" },
    ])
  })

  it("renders a VAT credit as a negative payable and accepts a zero deductible", async () => {
    await seedFebruaryPayments()
    await seedMonthlyVatPublisher()

    await update("vat-declaration", FEBRUARY_RETURN, { otherDeductible: 5000 })
    const credit = await fetchPeriod("vat-declaration", FEBRUARY_RETURN)
    await update("vat-declaration", FEBRUARY_RETURN, { otherDeductible: 0 })
    const none = await fetchPeriod("vat-declaration", FEBRUARY_RETURN)

    expect(jsonOf(credit)).toMatchObject({ otherDeductible: 5000, payable: -260 })
    expect(jsonOf(none)).toMatchObject({ otherDeductible: 0, payable: 4740 })
  })

  it("keeps the declared amounts and shows what the payments give now", async () => {
    const { second } = await seedFebruaryPayments()
    await seedMonthlyVatPublisher()
    await update("vat-declaration", FEBRUARY_RETURN, { declaredOn: "2027-04-08" })
    await prisma.invoice.delete({ where: { id: second } })

    const result = await fetchPeriod("vat-declaration", FEBRUARY_RETURN)

    expect(jsonOf(result)).toMatchObject({
      base: 23700,
      collected: 4740,
      drift: {
        currentBase: 11700,
        currentCollected: 2340,
        currentSelfAssessed: 0,
        currentPurchaseVat: 0,
      },
    })
  })

  it("updates the amount of a recorded instalment", async () => {
    await seedJulyDeposit(receipt)

    const result = await update("vat-declaration", JULY_DEPOSIT, { deposit: 1200.5 })

    expect(jsonOf(result)).toEqual({ id: JULY_DEPOSIT })
    expect(await storedVat()).toMatchObject([{ depositCents: 120050 }])
  })

  it.each([
    ["a deposit on a return", FEBRUARY_RETURN, { deposit: 100 }, "deposit_not_allowed"],
    [
      "a deductible on an instalment",
      JULY_DEPOSIT,
      { otherDeductible: 0 },
      "deductible_not_allowed",
    ],
    ["an instalment without amount", JULY_DEPOSIT, { deposit: null }, "deposit_required"],
    ["a new instalment", "vat:ACOMPTE_3514:2027-01-01", { deposit: 100 }, "period_not_found"],
    ["a zero deposit", JULY_DEPOSIT, { deposit: 0 }, "positive number of euros"],
    ["a negative deductible", FEBRUARY_RETURN, { otherDeductible: -1 }, "zero or a positive"],
    ["the former deductible field", FEBRUARY_RETURN, { deductible: 100 }, "Unrecognized key"],
  ])("refuses %s", async (_label, id, fields, message) => {
    await seedMonthlyVatPublisher()
    await seedJulyDeposit(receipt)

    const result = await update("vat-declaration", id, fields)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(message)
    expect(await storedVat()).toMatchObject([{ depositCents: 100000, otherDeductibleCents: null }])
  })

  it("clears an instalment, which then leaves the list", async () => {
    await seedJulyDeposit(receipt)

    const refused = await remove("vat-declaration", JULY_DEPOSIT, "acompte juillet 2026")
    const deleted = await remove("vat-declaration", JULY_DEPOSIT, "Acompte juillet 2026")
    const listed = await queryPeriods("vat-declaration")

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain('"Acompte juillet 2026"')
    expect(jsonOf(deleted)).toEqual({
      deleted: { entity: "vat-declaration", id: JULY_DEPOSIT, label: "Acompte juillet 2026" },
      cascade: [{ entity: "file", ids: [RECEIPT_KEY] }],
    })
    expect(jsonOf(listed)).toEqual({ rows: [], total: 0 })
    expect(deletedKeys()).toEqual([RECEIPT_KEY])
  })
})
