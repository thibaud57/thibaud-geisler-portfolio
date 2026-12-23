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
  seedFebruaryPayments,
  seedInvoice,
  seedInvoicedMission,
  seedMissionPhase,
  seedMonthlyVatPublisher,
  seedPublisher,
  seedUrssafDeclaration,
  seedVatDeclaration,
  storedRecordVersion,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"

import {
  findAccountingRatesForAdmin,
  findBillingDataForAdmin,
  findInvoiceFormContextForAdmin,
  findInvoicesForAdmin,
  findUrssafDeclarationsForAdmin,
  findVatDeclarationsForAdmin,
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

describe("findUrssafDeclarationsForAdmin", () => {
  const APRIL = new Date("2027-04-10T10:00:00Z")

  it("derives URSSAF months with revenue and contributions", async () => {
    const { first, second } = await seedFebruaryPayments()
    await seedAccountingRate()

    const periods = await findUrssafDeclarationsForAdmin(APRIL)

    const appliedRate = { contributionRateBp: 2580, withAcre: false }
    expect(periods).toEqual([
      {
        month: isoDayToDate("2027-03-01"),
        status: "A_DECLARER",
        dueOn: isoDayToDate("2027-04-30"),
        revenueEuros: 0,
        contributions: { kind: "computed", euros: 0 },
        invoices: [],
        record: null,
        appliedRate,
        drift: null,
      },
      {
        month: isoDayToDate("2027-02-01"),
        status: "A_DECLARER",
        dueOn: isoDayToDate("2027-03-31"),
        revenueEuros: 23700,
        contributions: { kind: "computed", euros: 6115 },
        invoices: [
          { id: first, number: "F202701-1" },
          { id: second, number: "F202702-2" },
        ],
        record: null,
        appliedRate,
        drift: null,
      },
    ])
  })

  it("keeps the frozen amounts and flags the drift after a payment moves", async () => {
    const { second } = await seedFebruaryPayments()
    await seedAccountingRate()
    await seedUrssafDeclaration({
      declaredOn: isoDayToDate("2027-03-20"),
      declaredRevenueEuros: 23700,
      declaredContributionsEuros: 6115,
    })
    await prisma.invoice.update({
      where: { id: second },
      data: { paidOn: isoDayToDate("2027-03-02") },
    })

    const periods = await findUrssafDeclarationsForAdmin(APRIL)

    expect(periods).toMatchObject([
      { month: isoDayToDate("2027-03-01"), revenueEuros: 12000, drift: null },
      {
        month: isoDayToDate("2027-02-01"),
        status: "DECLAREE",
        revenueEuros: 23700,
        contributions: { kind: "computed", euros: 6115 },
        drift: { currentRevenueEuros: 11700 },
      },
    ])
  })

  it("reads the record of a month with its postponed due date and its file", async () => {
    await seedFebruaryPayments()
    const file = {
      fileKey: "freelance/comptabilite/declarations/fevrier.pdf",
      fileName: "attestation.pdf",
      size: 1024,
    }
    const id = await seedUrssafDeclaration({
      ...file,
      dueOn: isoDayToDate("2027-04-30"),
      declaredOn: isoDayToDate("2027-04-02"),
      debitedOn: isoDayToDate("2027-04-30"),
      declaredRevenueEuros: 23700,
      notes: "Report de début d'activité",
    })
    const version = await storedRecordVersion(
      prisma.urssafDeclaration.findUniqueOrThrow({ where: { id } }),
    )

    const periods = await findUrssafDeclarationsForAdmin(APRIL)

    expect(periods[1]).toMatchObject({
      status: "PRELEVEE",
      dueOn: isoDayToDate("2027-04-30"),
      contributions: { kind: "rate_missing" },
      appliedRate: null,
      record: {
        id,
        version,
        declaredOn: isoDayToDate("2027-04-02"),
        debitedOn: isoDayToDate("2027-04-30"),
        notes: "Report de début d'activité",
        file,
      },
    })
  })
})

describe("findVatDeclarationsForAdmin", () => {
  const JANUARY = {
    kind: "CA3_MENSUELLE",
    periodStart: isoDayToDate("2027-01-01"),
    periodEnd: isoDayToDate("2027-01-31"),
  } as const
  const MARCH = new Date("2027-03-10T10:00:00Z")

  // Janvier 2027 : 11 700 € HT à 20 % et 5 000 € HT en franchise.
  async function seedJanuaryPayments() {
    const seed = await seedInvoicedMission()
    const taxed = await seed({ paidOn: isoDayToDate("2027-01-31") })
    await seed({
      month: isoDayToDate("2026-12-01"),
      number: "F202612-2",
      issuedOn: isoDayToDate("2026-12-31"),
      paidOn: isoDayToDate("2027-01-20"),
      quantity: 10,
      dailyRate: 500,
      vatRateBp: null,
    })
    return taxed
  }

  it("derives monthly CA3 with base, collected and payable VAT", async () => {
    await seedMonthlyVatPublisher()
    const taxed = await seedJanuaryPayments()
    await seedVatDeclaration({ ...JANUARY, deductibleCents: 20000 })

    const data = await findVatDeclarationsForAdmin(MARCH)

    expect(data).toMatchObject({ regimeIncomplete: false, vatLiable: true })
    expect(data.periods).toMatchObject([
      {
        kind: "CA3_MENSUELLE",
        periodStart: isoDayToDate("2027-02-01"),
        derived: true,
        status: "A_DECLARER",
        dueOn: null,
        baseCents: 0,
        payableCents: 0,
        record: null,
      },
      {
        ...JANUARY,
        derived: true,
        baseCents: 1170000,
        collectedCents: 234000,
        deductibleCents: 20000,
        depositCents: null,
        payableCents: 214000,
        invoices: [{ id: taxed, number: "F202701-1" }],
        drift: null,
      },
    ])
  })

  it("keeps the declared VAT, less the entered deductible, and flags the drift when an invoice disappears", async () => {
    await seedMonthlyVatPublisher()
    await seedVatDeclaration({
      ...JANUARY,
      declaredOn: isoDayToDate("2027-02-15"),
      declaredBaseCents: 1170000,
      declaredCollectedCents: 234000,
      deductibleCents: 20000,
    })

    const { periods } = await findVatDeclarationsForAdmin(MARCH)

    expect(periods[1]).toMatchObject({
      status: "DECLAREE",
      baseCents: 1170000,
      collectedCents: 234000,
      payableCents: 214000,
      drift: { currentBaseCents: 0, currentCollectedCents: 0 },
    })
  })

  it("imputes the stored deposits of the exercise in its CA12, even declared", async () => {
    await seedPublisher({
      vatLiableSince: isoDayToDate("2026-04-01"),
      vatRegime: "REEL_SIMPLIFIE",
    })
    const seed = await seedInvoicedMission()
    await seed({
      month: isoDayToDate("2026-04-01"),
      number: "F202604-1",
      issuedOn: isoDayToDate("2026-04-30"),
      paidOn: isoDayToDate("2026-05-10"),
      quantity: 20,
      dailyRate: 975,
    })
    const july = {
      kind: "ACOMPTE_3514",
      periodStart: isoDayToDate("2026-07-01"),
      periodEnd: isoDayToDate("2026-07-31"),
    } as const
    await seedVatDeclaration({ ...july, depositCents: 100000 })
    await seedVatDeclaration({
      ...july,
      periodStart: isoDayToDate("2025-07-01"),
      periodEnd: isoDayToDate("2025-07-31"),
      depositCents: 70000,
    })
    await seedVatDeclaration({
      kind: "CA12",
      periodStart: isoDayToDate("2026-01-01"),
      periodEnd: isoDayToDate("2026-12-31"),
      declaredOn: isoDayToDate("2027-03-01"),
      declaredBaseCents: 1950000,
      declaredCollectedCents: 390000,
    })

    const { periods } = await findVatDeclarationsForAdmin(MARCH)

    expect(periods).toMatchObject([
      { ...july, derived: false, depositCents: 100000, payableCents: 100000, invoices: [] },
      {
        kind: "CA12",
        derived: true,
        collectedCents: 390000,
        depositsImputedCents: 100000,
        payableCents: 290000,
        drift: null,
      },
      { kind: "ACOMPTE_3514", periodStart: isoDayToDate("2025-07-01"), derived: false },
    ])
  })

  it("lists nothing under the exemption", async () => {
    await seedJanuaryPayments()

    expect(await findVatDeclarationsForAdmin(MARCH)).toEqual({
      periods: [],
      regimeIncomplete: false,
      vatLiable: false,
    })
  })
})
