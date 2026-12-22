import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import {
  invoiceOfRank,
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedAccountingRate,
  seedActivityReport,
  seedClientMission,
  seedCompanyId,
  seedInvoice,
  seedInvoicedMission,
  seedMissionPhase,
  seedPublisher,
  storedRecordVersion,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"

import {
  findAccountingRatesForAdmin,
  findBillingDataForAdmin,
  findInvoiceFormContextForAdmin,
  findInvoicesForAdmin,
} from "./comptabilite"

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

// Une mission d'Acme portée par Globex, avec le CRA envoyé de mars 2027.
async function seedReportedMission() {
  const { globex, opportunityId } = await seedClientMission()
  const phaseId = await seedMissionPhase(opportunityId, globex)
  const reportId = await seedActivityReport(opportunityId, phaseId, {
    month: isoDayToDate("2027-03-01"),
    workedDays: 19,
    sentAt: isoDayToDate("2027-03-31"),
  })
  return { globex, opportunityId, phaseId, reportId }
}

describe("findBillingDataForAdmin", () => {
  it("lists reports to invoice with their estimated total", async () => {
    const { globex, opportunityId, phaseId, reportId } = await seedReportedMission()
    await seedActivityReport(opportunityId, phaseId)
    await seedInvoice({ opportunityId, phaseId, contractorId: globex })
    // Le mois en cours, non envoyé, n'est pas encore à facturer.
    await seedActivityReport(opportunityId, phaseId, { month: isoDayToDate("2027-04-01") })

    const { reportsToInvoice } = await findBillingDataForAdmin(new Date("2027-04-02T10:00:00Z"))

    expect(reportsToInvoice).toMatchObject([
      {
        id: reportId,
        opportunityId,
        month: isoDayToDate("2027-03-01"),
        workedDays: 19,
        dailyRate: 600,
        estimatedHtCents: 1140000,
        phaseLabel: "BDC T1",
        contractor: { name: "Globex" },
        client: { name: "Acme" },
      },
    ])
  })
})

describe("findBillingDataForAdmin on missions and publisher", () => {
  it("keeps the report of a finished mission while listing only ongoing missions", async () => {
    const finished = await seedReportedMission()
    const initech = await seedCompanyId({ slug: "initech", name: "Initech" })
    const ongoing = await seedAcceptedOpportunity({ clientId: initech })
    await seedMissionPhase(ongoing, initech, { endDate: isoDayToDate("2027-06-30") })

    const { reportsToInvoice, ongoingOpportunityIds } = await findBillingDataForAdmin(
      new Date("2027-04-02T10:00:00Z"),
    )

    expect([...ongoingOpportunityIds]).toEqual([ongoing])
    expect(reportsToInvoice.map((report) => report.id)).toEqual([finished.reportId])
  })

  it("reads the VAT status and the company of the publisher", async () => {
    await seedPublisher({ vatLiableSince: isoDayToDate("2027-01-01") })
    const { id: legalEntityId } = await prisma.legalEntity.findFirstOrThrow()
    const companyId = await seedCompanyId({ legalEntity: { connect: { id: legalEntityId } } })

    const { vatLiable, publisherCompanyId } = await findBillingDataForAdmin(NOW)

    expect({ vatLiable, publisherCompanyId }).toEqual({
      vatLiable: true,
      publisherCompanyId: companyId,
    })
  })
})

describe("findInvoiceFormContextForAdmin", () => {
  it("offers every worked report without invoice to the form", async () => {
    const { opportunityId, phaseId, reportId } = await seedReportedMission()
    const running = await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-04-01"),
    })
    await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-02-01"),
      workedDays: 0,
    })

    const { reports } = await findInvoiceFormContextForAdmin(new Date("2027-04-02T10:00:00Z"))

    expect(reports.map((report) => report.id)).toEqual([running, reportId])
  })

  it("offers no report when all are invoiced", async () => {
    const { globex, opportunityId, phaseId } = await seedReportedMission()
    await seedInvoice({
      opportunityId,
      phaseId,
      contractorId: globex,
      month: isoDayToDate("2027-03-01"),
      number: "F202703-1",
      issuedOn: isoDayToDate("2027-03-31"),
    })

    const { reports } = await findInvoiceFormContextForAdmin(NOW)

    expect(reports).toEqual([])
  })

  it.each([
    { vatLiableSince: isoDayToDate("2027-01-01"), expected: 2000 },
    { vatLiableSince: null, expected: null },
  ])(
    "prefills a 20 percent VAT rate only for a liable publisher, since $vatLiableSince",
    async ({ vatLiableSince, expected }) => {
      await seedPublisher({ vatLiableSince })

      const { defaultVatRateBp } = await findInvoiceFormContextForAdmin(NOW)

      expect(defaultVatRateBp).toBe(expected)
    },
  )
})
