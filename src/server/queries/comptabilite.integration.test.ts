import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import { isoDayToDate } from "@/lib/date-time"
import { updatePurchase } from "@/server/comptabilite/purchases"
import { JANUARY_RETURN as JANUARY, NO_PURCHASE_FILE } from "@/testing/comptabilite"
import { declareJanuary } from "@/testing/declarations"
import {
  invoiceOfRank,
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedAccountingRate,
  seedActivityReport,
  seedCompanyId,
  seedExpense,
  seedFebruaryPayments,
  seedInvoicedMission,
  seedKeyboard,
  seedMissionPhase,
  seedMonthlyVatPublisher,
  seedPublisher,
  seedPurchase,
  seedReportedMission,
  seedSelfAssessedPurchase,
  seedUrssafDeclaration,
  seedVatDeclaration,
  storedInvoice,
  storedPurchase,
  storedRecordVersion,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"

import {
  findAccountingRatesForAdmin,
  findBillingDataForAdmin,
  findInvoiceFormContextForAdmin,
  findInvoicesForAdmin,
  findPurchasesForAdmin,
  findPurchasingDataForAdmin,
  findReportsToInvoiceForAdmin,
  findUrssafDeclarationsForAdmin,
  findVatDeclarationsForAdmin,
  readDeclarationSources,
  urssafPeriodsFrom,
  vatPeriodsFrom,
} from "./comptabilite"

const NOW = new Date("2027-02-01T10:00:00Z")

beforeEach(() => resetDatabase(ACCOUNTING_TEST_TABLES))

describe("findInvoicesForAdmin", () => {
  it("reads invoices with their amounts, status and parties", async () => {
    const seed = await seedInvoicedMission()
    await seedAccountingRate()
    const invoiceId = await seed()
    const version = await storedRecordVersion(storedInvoice(invoiceId))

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
    await seedAccountingRate({
      validFrom: isoDayToDate("2028-01-01"),
      microCeilingCents: 8_360_000,
    })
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
    const later = await seedAccountingRate({
      validFrom: isoDayToDate("2028-01-01"),
      microCeilingCents: 8_360_000,
    })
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
        microCeilingCents: null,
      },
      { id: later, validFrom: isoDayToDate("2028-01-01"), microCeilingCents: 8_360_000 },
    ])
  })

  it("returns no rate without a publisher", async () => {
    const rates = await findAccountingRatesForAdmin()

    expect(rates).toEqual([])
  })
})

// Une mission d'Acme portée par Globex, avec le CRA envoyé de mars 2027.
const seedMarchReport = () =>
  seedReportedMission({
    month: isoDayToDate("2027-03-01"),
    workedDays: 19,
    sentAt: isoDayToDate("2027-03-31"),
  })

describe("findBillingDataForAdmin", () => {
  it("lists reports to invoice with their estimated total", async () => {
    const { opportunityId, phaseId, reportId, invoice } = await seedMarchReport()
    await seedActivityReport(opportunityId, phaseId)
    await invoice()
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

  it("returns the reports to invoice unchanged", async () => {
    const { opportunityId, phaseId, reportId } = await seedMarchReport()
    await seedActivityReport(opportunityId, phaseId, { month: isoDayToDate("2027-04-01") })
    const now = new Date("2027-04-02T10:00:00Z")

    const { reportsToInvoice } = await findBillingDataForAdmin(now)

    expect(reportsToInvoice.map(({ id }) => id)).toEqual([reportId])
    expect(reportsToInvoice).toEqual(await findReportsToInvoiceForAdmin(now))
  })
})

describe("findBillingDataForAdmin on missions and publisher", () => {
  it("keeps the report of a finished mission while listing only ongoing missions", async () => {
    const finished = await seedMarchReport()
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
    const { opportunityId, phaseId, reportId } = await seedMarchReport()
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
    const { invoice } = await seedMarchReport()
    await invoice({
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
    await seedVatDeclaration({ ...JANUARY, otherDeductibleCents: 20000 })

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
        otherDeductibleCents: 20000,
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
      otherDeductibleCents: 20000,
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

const MID_MARCH = new Date("2027-03-15T10:00:00Z")

describe("readDeclarationSources", () => {
  // Les factures arrivent par rang décroissant, les périodes les listent par date de paiement.
  it("derives from one reading the periods each declaration reads on its own", async () => {
    await seedMonthlyVatPublisher()
    await seedAccountingRate()
    const seed = await seedInvoicedMission()
    await seed({ paidOn: isoDayToDate("2027-02-15") })
    await seed({ ...invoiceOfRank(2), paidOn: isoDayToDate("2027-02-28") })
    await seed({ ...invoiceOfRank(3) })
    await seedPurchase()
    await seedUrssafDeclaration({ declaredOn: isoDayToDate("2027-03-10") })
    await seedVatDeclaration({ ...JANUARY, declaredOn: isoDayToDate("2027-02-15") })
    const today = isoDayToDate("2027-03-15")

    const sources = await readDeclarationSources(MID_MARCH)

    const { paidInvoices: invoices, rates, regime, purchases } = sources
    expect(urssafPeriodsFrom({ records: sources.urssafRecords, invoices, rates }, today)).toEqual(
      await findUrssafDeclarationsForAdmin(MID_MARCH),
    )
    expect(
      vatPeriodsFrom({ records: sources.vatRecords, invoices, purchases, regime }, today),
    ).toEqual(await findVatDeclarationsForAdmin(MID_MARCH))
  })
})

// 11 700 € HT à 20 % payés en janvier, 12 000 € en février.
async function seedTwoTaxedMonths() {
  await seedMonthlyVatPublisher()
  const seed = await seedInvoicedMission()
  await seed({ paidOn: isoDayToDate("2027-01-31") })
  await seed({ ...invoiceOfRank(2), quantity: 20, paidOn: isoDayToDate("2027-02-28") })
}

async function readTwoMonths() {
  const { periods } = await findVatDeclarationsForAdmin(MID_MARCH)
  const [february, january] = periods
  return { january, february }
}

const seedPhoneAndTrain = async () => ({
  phone: await seedPurchase({
    label: "Téléphone",
    category: "TELECOM",
    htCents: 70000,
    vatCents: 14000,
    professionalShare: 60,
  }),
  train: await seedPurchase({
    label: "Train",
    category: "TRANSPORT",
    htCents: 16364,
    vatCents: 1636,
    issuedOn: isoDayToDate("2027-01-11"),
  }),
})

const seedWebcam = () =>
  seedPurchase({ label: "Webcam", htCents: 7500, vatCents: 1500, ...NO_PURCHASE_FILE })

describe("findVatDeclarationsForAdmin with purchases", () => {
  beforeEach(seedTwoTaxedMonths)

  it("fills the deductible VAT of the month a purchase was paid in", async () => {
    const screen = await seedPurchase()

    const { january } = await readTwoMonths()

    expect(january).toMatchObject({
      purchases: [{ id: screen, label: "Écran 27 pouces" }],
      purchaseVatCents: 20000,
      equipmentCents: 20000,
      lateCents: 0,
      otherDeductibleCents: null,
      deductibleCents: 20000,
      payableCents: 214000,
    })
  })

  it("adds a self-assessed VAT on both sides of its month", async () => {
    await seedSelfAssessedPurchase({ issuedOn: isoDayToDate("2027-02-03") })

    const { february } = await readTwoMonths()

    expect(february).toMatchObject({
      collectedCents: 240000,
      selfAssessedBaseCents: 10800,
      selfAssessedCents: 2160,
      deductibleCents: 2160,
      payableCents: 240000,
    })
  })

  it("counts the professional share and nothing of an excluded category", async () => {
    const { phone, train } = await seedPhoneAndTrain()

    const { january } = await readTwoMonths()

    expect(january).toMatchObject({
      purchases: [{ id: phone, label: "Téléphone" }],
      deductibleCents: 8400,
    })
    expect(await findPurchasesForAdmin(MID_MARCH)).toMatchObject([
      { id: phone, recoverableCents: 8400, status: "A_RECUPERER" },
      { id: train, recoverableCents: 0, status: "NON_RECUPERABLE", vatPeriod: null },
    ])
  })

  it("counts a purchase only once its invoice is deposited", async () => {
    const webcam = await seedWebcam()
    const [missing] = await findPurchasesForAdmin(MID_MARCH)
    const { january: without } = await readTwoMonths()

    await prisma.purchase.update({
      where: { id: webcam },
      data: {
        fileKey: "freelance/comptabilite/achats/webcam.pdf",
        fileName: "webcam.pdf",
        size: 10,
      },
    })

    expect(missing).toMatchObject({
      status: "SANS_FACTURE",
      recoverableCents: 0,
      awaitedCents: 1500,
      file: null,
    })
    expect(without).toMatchObject({ purchases: [], deductibleCents: null })
    expect(await findPurchasesForAdmin(MID_MARCH)).toMatchObject([
      { status: "A_RECUPERER", recoverableCents: 1500, awaitedCents: 0 },
    ])
    expect((await readTwoMonths()).january).toMatchObject({ deductibleCents: 1500 })
  })

  it("carries a purchase entered after the declaration to the next period", async () => {
    const screen = await seedPurchase()
    await declareJanuary(MID_MARCH)
    const keyboard = await seedKeyboard()

    const { january, february } = await readTwoMonths()

    expect(january).toMatchObject({
      purchases: [{ id: screen }],
      deductibleCents: 20000,
      equipmentCents: 20000,
      drift: null,
    })
    expect(february).toMatchObject({
      purchases: [{ id: keyboard }],
      purchaseVatCents: 3000,
      equipmentCents: 0,
      lateCents: 3000,
    })
  })

  it("keeps the declared amounts and flags the drift of a purchase changed afterwards", async () => {
    const screen = await seedPurchase()
    await declareJanuary(MID_MARCH)
    await updatePurchase(screen, { vatCents: 18000 }, null, MID_MARCH)

    const { january } = await readTwoMonths()

    expect(january).toMatchObject({
      purchaseVatCents: 20000,
      deductibleCents: 20000,
      // Le détail d'aujourd'hui ne sommerait plus au montant déclaré.
      equipmentCents: 0,
      lateCents: 0,
      payableCents: 214000,
      drift: { currentSelfAssessedCents: 0, currentPurchaseVatCents: 18000 },
    })
  })

  it("keeps the self-assessed base while only a billed purchase drifts", async () => {
    const screen = await seedPurchase()
    await seedSelfAssessedPurchase()
    await declareJanuary(MID_MARCH)
    await updatePurchase(screen, { vatCents: 18000 }, null, MID_MARCH)

    const { january } = await readTwoMonths()

    expect(january).toMatchObject({
      selfAssessedCents: 2160,
      selfAssessedBaseCents: 10800,
      equipmentCents: 0,
      lateCents: 0,
      drift: { currentSelfAssessedCents: 2160, currentPurchaseVatCents: 20160 },
    })
  })

  it("drops the self-assessed base once the self-assessed VAT drifts", async () => {
    const hosting = await seedSelfAssessedPurchase()
    await declareJanuary(MID_MARCH)
    await updatePurchase(hosting, { htCents: 5000 }, null, MID_MARCH)

    const { january } = await readTwoMonths()

    expect(january).toMatchObject({
      selfAssessedCents: 2160,
      selfAssessedBaseCents: 0,
      drift: { currentSelfAssessedCents: 1000 },
    })
  })

  it("reads the purchase again once the declaration date is cleared", async () => {
    const screen = await seedPurchase()
    await declareJanuary(MID_MARCH)
    await updatePurchase(screen, { vatCents: 18000 }, null, MID_MARCH)

    await declareJanuary(MID_MARCH, null)

    expect((await readTwoMonths()).january).toMatchObject({ deductibleCents: 18000, drift: null })
    expect(await findPurchasesForAdmin(MID_MARCH)).toMatchObject([
      { status: "A_RECUPERER", attached: false },
    ])
  })

  it("reads a declaration older than the purchases unchanged", async () => {
    await seedVatDeclaration({
      ...JANUARY,
      declaredOn: isoDayToDate("2027-02-15"),
      declaredBaseCents: 1170000,
      declaredCollectedCents: 234000,
      otherDeductibleCents: 20000,
    })

    const { january } = await readTwoMonths()

    expect(january).toMatchObject({
      purchases: [],
      selfAssessedCents: 0,
      purchaseVatCents: 0,
      deductibleCents: 20000,
      payableCents: 214000,
      drift: null,
    })
  })
})

describe("findPurchasesForAdmin", () => {
  beforeEach(seedTwoTaxedMonths)

  it("lists the purchases with their status and period", async () => {
    const screen = await seedPurchase({ invoiceNumber: "AS-1", notes: "Bureau" })
    await declareJanuary(MID_MARCH)
    const hosting = await seedSelfAssessedPurchase({ issuedOn: isoDayToDate("2027-02-03") })
    const stored = await storedPurchase(screen)

    const purchases = await findPurchasesForAdmin(MID_MARCH)

    expect(purchases).toEqual([
      expect.objectContaining({
        id: hosting,
        vatCents: 2160,
        ttcCents: 10800,
        status: "A_RECUPERER",
        attached: false,
        vatPeriod: { id: "vat:CA3_MENSUELLE:2027-02-01", label: "Février 2027" },
      }),
      {
        id: screen,
        version: await storedRecordVersion(storedPurchase(screen)),
        label: "Écran 27 pouces",
        supplier: "Acme Store",
        invoiceNumber: "AS-1",
        expense: null,
        category: "MATERIEL",
        vatKind: "FACTUREE",
        htCents: 100000,
        vatCents: 20000,
        ttcCents: 120000,
        professionalShare: 100,
        recoverableCents: 20000,
        awaitedCents: 0,
        status: "RECUPEREE",
        attached: true,
        issuedOn: isoDayToDate("2027-01-12"),
        paidOn: isoDayToDate("2027-01-12"),
        notes: "Bureau",
        file: { fileKey: stored.fileKey, fileName: "facture.pdf", size: 1024 },
        vatPeriod: { id: "vat:CA3_MENSUELLE:2027-01-01", label: "Janvier 2027" },
      },
    ])
  })

  it("recovers nothing before the liability", async () => {
    const before = { issuedOn: isoDayToDate("2026-12-31") }
    await seedPurchase(before)
    await seedPurchase({ ...before, ...NO_PURCHASE_FILE })

    const purchases = await findPurchasesForAdmin(MID_MARCH)

    const nothing = {
      status: "NON_RECUPERABLE",
      recoverableCents: 0,
      awaitedCents: 0,
      vatPeriod: null,
    }
    expect(purchases).toMatchObject([nothing, nothing])
    expect((await readTwoMonths()).january).toMatchObject({ purchases: [] })
  })
})

describe("findPurchasingDataForAdmin", () => {
  it("offers only the active professional expenses as budget lines", async () => {
    const hosting = await seedExpense()
    await seedExpense({ name: "Assurance habitation", usage: "PERSO" })
    await seedExpense({ name: "Ancien forfait", endsOn: isoDayToDate("2027-03-14") })

    const { expenseOptions } = await findPurchasingDataForAdmin(MID_MARCH)

    expect(expenseOptions).toEqual([{ id: hosting, name: "Hébergement web" }])
  })
})
