import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({ adminR2: { send: vi.fn() }, R2_ADMIN_BUCKET: "test-admin-bucket" }))

import { isoDayToDate } from "@/lib/date-time"
import { companyIdSchema } from "@/lib/ids"
import { updateBankAccount } from "@/server/finances/bank-accounts"
import { JANUARY_RETURN } from "@/testing/comptabilite"
import { NOW } from "@/testing/finances"
import {
  invoiceOfRank,
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedBankAccount,
  seedClientPhase,
  seedContractDocument,
  seedExpense,
  seedFebruaryReturn,
  seedInstitution,
  seedMissionPhase,
  seedMonthlyVatPublisher,
  seedPlacement,
  seedPurchase,
  seedUrssafDeclaration,
  seedVatDeclaration,
} from "@/testing/prisma"
import { TREASURY_TEST_TABLES } from "@/testing/test-tables"

import { findTreasuryForAdmin } from "./treasury"

// La situation de départ du spec : janvier prélevé à l'URSSAF seul, février dû des deux côtés.
async function seedStartingSituation() {
  await seedMonthlyVatPublisher()
  await seedAccountingRate({ contributionRateBp: 2500, taxProvisionRateBp: 200 })
  const { globex, opportunityId, invoice } = await seedClientPhase()
  await invoice({
    quantity: 20,
    dailyRate: 500,
    issuedOn: isoDayToDate("2027-01-10"),
    paidOn: isoDayToDate("2027-01-20"),
  })
  await invoice({
    ...invoiceOfRank(2),
    issuedOn: isoDayToDate("2027-02-10"),
    quantity: 16,
    dailyRate: 500,
    paidOn: isoDayToDate("2027-02-20"),
  })
  await seedUrssafDeclaration({
    month: isoDayToDate("2027-01-01"),
    declaredOn: isoDayToDate("2027-02-05"),
    debitedOn: isoDayToDate("2027-02-28"),
    declaredRevenueEuros: 10000,
    declaredContributionsEuros: 2500,
  })
  await seedMissionPhase(opportunityId, globex, {
    documentId: await seedContractDocument(globex, { signedAt: isoDayToDate("2026-12-15") }),
    startDate: isoDayToDate("2027-04-01"),
    endDate: isoDayToDate("2027-06-30"),
  })
  await seedExpense({ usage: "PERSO", category: "LOGEMENT", amountCents: 200000 })
  await seedBankAccount({ name: "Compte pro", kind: "PRO", balanceCents: 2140000 })
  const companyId = companyIdSchema.parse(await seedInstitution("globex-banque", "Globex Banque"))
  const currentAccount = {
    name: "Compte courant",
    companyId,
    kind: "PERSO",
    balanceCents: 560000,
    balanceOn: isoDayToDate("2027-03-10"),
    notes: null,
  } as const
  const currentAccountId = await seedBankAccount(currentAccount)
  await seedBankAccount({ name: "Livret impôts", kind: "PROVISION", balanceCents: 500000 })
  await seedPlacement({
    placement: { name: "Livret de sécurité", category: "EPARGNE", targetShare: null },
    statements: [{ on: isoDayToDate("2027-03-01"), valueCents: 1600000 }],
  })
  return { invoice, currentAccount, currentAccountId }
}

const seedMarchPayment = (invoice: Awaited<ReturnType<typeof seedStartingSituation>>["invoice"]) =>
  invoice({
    ...invoiceOfRank(3),
    issuedOn: isoDayToDate("2027-03-01"),
    quantity: 20,
    dailyRate: 500,
    paidOn: isoDayToDate("2027-03-05"),
  })

beforeEach(() => resetDatabase(TREASURY_TEST_TABLES))

describe("findTreasuryForAdmin", () => {
  it("reads the starting situation", async () => {
    await seedStartingSituation()

    const data = await findTreasuryForAdmin(NOW)

    expect(data).toMatchObject({
      today: isoDayToDate("2027-03-15"),
      totals: { balanceCents: 4800000, proCents: 2140000, provisionCents: 500000 },
      setAside: {
        taxCents: 36000,
        urssafCents: 200000,
        vatCents: 360000,
        vatPeriodCount: 2,
        totalCents: 596000,
        gaps: [],
      },
      availableCents: 4204000,
      vitalCents: 200000,
      receivables: { count: 0, lastPaid: { number: "F202702-2" } },
      thresholds: [
        { key: "runway", ok: true },
        { key: "provision", ok: false, missingCents: 96000 },
        { key: "late_invoice", ok: true },
        { key: "signed_mission", ok: true, signedUntil: isoDayToDate("2027-06-30") },
      ],
    })
    expect(data.runwayMonths).toBeCloseTo(21.02)
    expect(data.rows.map(({ kind }) => kind)).toEqual(["PRO", "PERSO", "PROVISION", "EPARGNE"])
    expect(data.companies.map(({ name }) => name)).toContain("Globex Banque")
  })

  it("follows the new balance of an account", async () => {
    const { currentAccount, currentAccountId } = await seedStartingSituation()
    await updateBankAccount(currentAccountId, {
      ...currentAccount,
      balanceCents: 460000,
      balanceOn: isoDayToDate("2027-03-15"),
    })

    const data = await findTreasuryForAdmin(NOW)

    expect(data).toMatchObject({ totals: { balanceCents: 4700000 }, availableCents: 4104000 })
    expect(data.runwayMonths).toBeCloseTo(20.52)
  })

  it("counts an invoice paid this month", async () => {
    const { invoice } = await seedStartingSituation()
    await seedMarchPayment(invoice)

    const data = await findTreasuryForAdmin(NOW)

    expect(data.setAside).toMatchObject({
      taxCents: 56000,
      urssafCents: 450000,
      urssafCurrentMonth: true,
      vatCents: 560000,
    })
  })

  it("drops the URSSAF and VAT of a debited month and keeps its income tax", async () => {
    const { invoice } = await seedStartingSituation()
    await seedMarchPayment(invoice)
    const debited = {
      declaredOn: isoDayToDate("2027-04-05"),
      debitedOn: isoDayToDate("2027-04-09"),
    }
    await seedUrssafDeclaration({ month: isoDayToDate("2027-03-01"), ...debited })
    await seedVatDeclaration({
      kind: "CA3_MENSUELLE",
      periodStart: isoDayToDate("2027-03-01"),
      periodEnd: isoDayToDate("2027-03-31"),
      ...debited,
    })

    const data = await findTreasuryForAdmin(new Date("2027-04-10T12:00:00Z"))

    expect(data.setAside).toMatchObject({
      taxCents: 56000,
      urssafCents: 200000,
      vatCents: 360000,
    })
  })

  it("deducts the recoverable VAT of a purchase from the current period", async () => {
    const { invoice } = await seedStartingSituation()
    await seedMarchPayment(invoice)
    await seedPurchase({
      issuedOn: isoDayToDate("2027-03-08"),
      paidOn: isoDayToDate("2027-03-08"),
    })

    const data = await findTreasuryForAdmin(NOW)

    expect(data.setAside.vatCents).toBe(540000)
  })

  it("counts a late purchase once, in the earlier period still open", async () => {
    const { invoice } = await seedStartingSituation()
    await seedMarchPayment(invoice)
    await seedPurchase({
      issuedOn: isoDayToDate("2027-02-08"),
      paidOn: isoDayToDate("2027-02-08"),
    })

    const data = await findTreasuryForAdmin(NOW)

    expect(data.setAside).toMatchObject({ vatCents: 540000, vatPeriodCount: 3 })
  })

  it("counts a late purchase in the current period once the earlier ones are declared", async () => {
    const { invoice } = await seedStartingSituation()
    await seedMarchPayment(invoice)
    const debited = {
      declaredOn: isoDayToDate("2027-03-05"),
      debitedOn: isoDayToDate("2027-03-09"),
    }
    await seedVatDeclaration({ ...JANUARY_RETURN, ...debited })
    await seedFebruaryReturn(debited)
    await seedPurchase({
      issuedOn: isoDayToDate("2027-02-08"),
      paidOn: isoDayToDate("2027-02-08"),
    })

    const data = await findTreasuryForAdmin(NOW)

    expect(data.setAside).toMatchObject({ vatCents: 180000, vatPeriodCount: 1 })
  })

  // 256,256 € par facture feraient 512 € : la somme du mois s'arrondit une seule fois.
  it("rounds the contributions on the month, not on each invoice", async () => {
    await seedMonthlyVatPublisher()
    await seedAccountingRate({ contributionRateBp: 2560 })
    const { invoice } = await seedClientPhase()
    const paid = { quantity: 1, dailyRate: 1001, paidOn: isoDayToDate("2027-03-05") }
    await invoice({ ...paid, issuedOn: isoDayToDate("2027-03-01") })
    await invoice({ ...invoiceOfRank(2), ...paid, issuedOn: isoDayToDate("2027-03-01") })

    const data = await findTreasuryForAdmin(NOW)

    expect(data.setAside.urssafCents).toBe(51300)
  })

  it.each([
    "invoice",
    "accountingRate",
    "purchase",
    "urssafDeclaration",
    "vatDeclaration",
    "expense",
    "loan",
    "placement",
    "bankAccount",
  ] as const)("reads the %s table once", async (table) => {
    await seedStartingSituation()
    const findMany = vi.spyOn(prisma[table], "findMany")

    await findTreasuryForAdmin(NOW)

    expect(findMany).toHaveBeenCalledTimes(1)
    findMany.mockRestore()
  })
})
