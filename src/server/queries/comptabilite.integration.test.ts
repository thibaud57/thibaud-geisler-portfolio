import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import {
  invoiceOfRank,
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedInvoicedMission,
  storedRecordVersion,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"

import { findAccountingRatesForAdmin, findInvoicesForAdmin } from "./comptabilite"

const NOW = new Date("2027-02-01T10:00:00Z")

beforeEach(() => resetDatabase(ACCOUNTING_TEST_TABLES))

describe("findInvoicesForAdmin", () => {
  it("reads invoices with their amounts, status and parties", async () => {
    const seed = await seedInvoicedMission()
    await seedAccountingRate()
    const invoiceId = await seed()
    const version = await storedRecordVersion(
      prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } }),
    )

    const { invoices } = await findInvoicesForAdmin(NOW)

    expect(invoices).toMatchObject([
      {
        id: invoiceId,
        version,
        phaseLabel: "BDC T1",
        month: isoDayToDate("2027-01-01"),
        number: "F202701-1",
        rank: 1,
        dueOn: isoDayToDate("2027-03-02"),
        status: "EN_ATTENTE",
        amounts: {
          htCents: 1170000,
          vatCents: 234000,
          ttcCents: 1404000,
          deductions: {
            kind: "computed",
            contributionsCents: 301900,
            netAfterContributionsCents: 868100,
            taxProvisionCents: 117000,
            netCents: 751100,
          },
        },
        contractor: { name: "Globex" },
        client: { name: "Acme" },
        file: null,
      },
    ])
  })

  it("reads the stored PDF of an invoice", async () => {
    const seed = await seedInvoicedMission()
    const file = {
      fileKey: "freelance/comptabilite/factures/acme.pdf",
      fileName: "facture.pdf",
      size: 1024,
    }
    await seed(file)

    const { invoices } = await findInvoicesForAdmin(NOW)

    expect(invoices[0]?.file).toEqual(file)
  })

  it("reads the status on the Paris day", async () => {
    const seed = await seedInvoicedMission()
    await seed()

    // 23 h 30 UTC le jour de l'échéance : déjà le lendemain à Paris.
    const { invoices } = await findInvoicesForAdmin(new Date("2027-03-02T23:30:00Z"))

    expect(invoices[0]?.status).toBe("EN_RETARD")
  })

  it("applies the rate in force at payment", async () => {
    const seed = await seedInvoicedMission()
    await seedAccountingRate({ contributionRateBp: 1290, withAcre: true })
    await seedAccountingRate({ validFrom: isoDayToDate("2028-01-01") })
    await seed({
      month: isoDayToDate("2027-12-01"),
      number: "F202712-2",
      issuedOn: isoDayToDate("2027-12-01"),
      paidOn: isoDayToDate("2028-01-10"),
    })
    await seed({
      month: isoDayToDate("2027-11-01"),
      number: "F202711-1",
      issuedOn: isoDayToDate("2027-11-20"),
    })

    const { invoices } = await findInvoicesForAdmin(NOW)

    expect(invoices.map(({ number, appliedRate }) => ({ number, appliedRate }))).toEqual([
      {
        number: "F202712-2",
        appliedRate: {
          validFrom: isoDayToDate("2028-01-01"),
          withAcre: false,
          contributionRateBp: 2580,
          taxProvisionRateBp: 1000,
        },
      },
      {
        number: "F202711-1",
        appliedRate: {
          validFrom: isoDayToDate("2027-01-01"),
          withAcre: true,
          contributionRateBp: 1290,
          taxProvisionRateBp: 1000,
        },
      },
    ])
  })

  it("reports a missing rate for an invoice applied before the first rate", async () => {
    const seed = await seedInvoicedMission()
    await seedAccountingRate({ validFrom: isoDayToDate("2028-01-01") })
    await seed()

    const { invoices } = await findInvoicesForAdmin(NOW)

    expect(invoices).toMatchObject([
      {
        appliedRate: null,
        amounts: { htCents: 1170000, deductions: { kind: "rate_missing" } },
      },
    ])
  })

  it("sorts by decreasing rank, unreadable numbers last by decreasing issue date", async () => {
    const seed = await seedInvoicedMission()
    await seed({ ...invoiceOfRank(1), number: "INV-A" })
    await seed({ ...invoiceOfRank(2), number: "F202702-7" })
    await seed({ ...invoiceOfRank(3), number: "INV-B" })
    await seed({ ...invoiceOfRank(4), number: "F202704-3" })

    const { invoices } = await findInvoicesForAdmin(NOW)

    expect(invoices.map((invoice) => invoice.number)).toEqual([
      "F202702-7",
      "F202704-3",
      "INV-B",
      "INV-A",
    ])
  })

  it("lists missing ranks", async () => {
    const seed = await seedInvoicedMission()
    await seed(invoiceOfRank(1))
    await seed(invoiceOfRank(2))
    await seed(invoiceOfRank(4))

    const { missingRanks } = await findInvoicesForAdmin(NOW)

    expect(missingRanks).toEqual([3])
  })
})

describe("findAccountingRatesForAdmin", () => {
  it("reads the publisher rates in start order", async () => {
    const later = await seedAccountingRate({ validFrom: isoDayToDate("2028-01-01") })
    const first = await seedAccountingRate({ contributionRateBp: 1290, withAcre: true })
    const version = await storedRecordVersion(
      prisma.accountingRate.findUniqueOrThrow({ where: { id: first } }),
    )

    const rates = await findAccountingRatesForAdmin()

    expect(rates).toMatchObject([
      {
        id: first,
        version,
        validFrom: isoDayToDate("2027-01-01"),
        contributionRateBp: 1290,
        withAcre: true,
        taxProvisionRateBp: 1000,
      },
      { id: later, validFrom: isoDayToDate("2028-01-01") },
    ])
  })

  it("returns no rate without a publisher", async () => {
    const rates = await findAccountingRatesForAdmin()

    expect(rates).toEqual([])
  })
})
