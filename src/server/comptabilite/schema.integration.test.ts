import { beforeEach, describe, expect, it } from "vitest"

import { checkViolation } from "@/testing/matchers"
import {
  invoiceOfRank,
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedInvoicedMission,
  seedUrssafDeclaration,
  seedVatDeclaration,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"

beforeEach(() => resetDatabase(ACCOUNTING_TEST_TABLES))

const storedInvoices = () => prisma.invoice.findMany({ orderBy: { month: "asc" } })

describe("invoice and accounting rate constraints", () => {
  it("rejects a non positive or thousandth quantity", async () => {
    const invoice = await seedInvoicedMission()

    await expect(invoice({ quantity: 0 })).rejects.toMatchObject(
      checkViolation("Invoice_quantity_check"),
    )
    await expect(invoice({ quantity: 19.555 })).rejects.toMatchObject(
      checkViolation("Invoice_quantity_check"),
    )
  })

  // 8,2, 4,35 et 36,25 : des centièmes que le binaire n'écrit pas tous exactement.
  it("accepts a quantity in hundredths that binary floats cannot write exactly", async () => {
    const invoice = await seedInvoicedMission()

    await invoice({ ...invoiceOfRank(1), quantity: 8.2 })
    await invoice({ ...invoiceOfRank(2), quantity: 4.35 })
    await invoice({ ...invoiceOfRank(3), quantity: 36.25 })

    expect((await storedInvoices()).map(({ quantity }) => quantity)).toEqual([8.2, 4.35, 36.25])
  })

  it("rejects a non positive daily rate", async () => {
    const invoice = await seedInvoicedMission()

    const creation = invoice({ dailyRate: 0 })

    await expect(creation).rejects.toMatchObject(checkViolation("Invoice_dailyRate_check"))
  })

  it("rejects a VAT rate out of bounds", async () => {
    const invoice = await seedInvoicedMission()

    await expect(invoice({ vatRateBp: 10001 })).rejects.toMatchObject(
      checkViolation("Invoice_vatRateBp_check"),
    )
    await expect(invoice({ vatRateBp: -1 })).rejects.toMatchObject(
      checkViolation("Invoice_vatRateBp_check"),
    )
  })

  it("rejects a taxable base without a positive VAT rate", async () => {
    const invoice = await seedInvoicedMission()

    await expect(invoice({ vatBaseCents: 500000, vatRateBp: null })).rejects.toMatchObject(
      checkViolation("Invoice_vatBaseCents_check"),
    )
    await expect(invoice({ vatBaseCents: 500000, vatRateBp: 0 })).rejects.toMatchObject(
      checkViolation("Invoice_vatBaseCents_check"),
    )
  })

  it("rejects a payment before issue and an issue before the month", async () => {
    const invoice = await seedInvoicedMission()

    await expect(invoice({ paidOn: new Date("2027-01-30") })).rejects.toMatchObject(
      checkViolation("Invoice_paidOn_check"),
    )
    await expect(invoice({ month: new Date("2027-02-01") })).rejects.toMatchObject(
      checkViolation("Invoice_issuedOn_check"),
    )
  })

  it("rejects an empty file size", async () => {
    const invoice = await seedInvoicedMission()

    const creation = invoice({ size: 0 })

    await expect(creation).rejects.toMatchObject(checkViolation("Invoice_size_check"))
  })

  it("rejects accounting rates out of bounds", async () => {
    await expect(seedAccountingRate({ contributionRateBp: 10001 })).rejects.toMatchObject(
      checkViolation("AccountingRate_contributionRateBp_check"),
    )
    await expect(seedAccountingRate({ taxProvisionRateBp: -1 })).rejects.toMatchObject(
      checkViolation("AccountingRate_taxProvisionRateBp_check"),
    )
  })

  it("accepts a half day quantity, an hour quantity in hundredths and a reverse charge rate", async () => {
    const invoice = await seedInvoicedMission()

    await invoice({ ...invoiceOfRank(1), quantity: 19.5 })
    await invoice({ ...invoiceOfRank(2), unit: "HEURE", quantity: 36.25, vatRateBp: 0 })

    expect(
      (await storedInvoices()).map(({ quantity, vatRateBp }) => [quantity, vatRateBp]),
    ).toEqual([
      [19.5, 2000],
      [36.25, 0],
    ])
  })
})

const JANUARY = {
  kind: "CA3_MENSUELLE",
  periodStart: new Date("2027-01-01"),
  periodEnd: new Date("2027-01-31"),
} as const

describe("declaration constraints", () => {
  it("rejects unordered periods", async () => {
    const creation = seedVatDeclaration({ ...JANUARY, periodEnd: new Date("2026-12-31") })

    await expect(creation).rejects.toMatchObject(checkViolation("VatDeclaration_period_check"))
  })

  it("rejects negative amounts", async () => {
    await expect(seedVatDeclaration({ ...JANUARY, deductibleCents: -1 })).rejects.toMatchObject(
      checkViolation("VatDeclaration_deductibleCents_check"),
    )
    await expect(seedUrssafDeclaration({ declaredRevenueEuros: -1 })).rejects.toMatchObject(
      checkViolation("UrssafDeclaration_declaredRevenueEuros_check"),
    )
  })

  it("allows a deposit amount on a deposit only", async () => {
    await expect(seedVatDeclaration({ ...JANUARY, depositCents: 100000 })).rejects.toMatchObject(
      checkViolation("VatDeclaration_depositCents_check"),
    )
    await expect(seedVatDeclaration({ ...JANUARY, kind: "ACOMPTE_3514" })).rejects.toMatchObject(
      checkViolation("VatDeclaration_depositCents_check"),
    )
  })

  it("rejects a debit without a declaration or before it", async () => {
    const debitedOn = new Date("2027-03-01")

    await expect(seedUrssafDeclaration({ debitedOn })).rejects.toMatchObject(
      checkViolation("UrssafDeclaration_debitedOn_check"),
    )
    await expect(
      seedVatDeclaration({ ...JANUARY, debitedOn, declaredOn: new Date("2027-03-02") }),
    ).rejects.toMatchObject(checkViolation("VatDeclaration_debitedOn_check"))
  })
})
