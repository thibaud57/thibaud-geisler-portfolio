import { describe, expect, it } from "vitest"

import { isoDayToDate as day } from "@/lib/date-time"
import { JANUARY_RETURN as JANUARY, NO_PURCHASE_VAT } from "@/testing/comptabilite"

import type { PurchaseVat } from "./purchase-periods"
import {
  declarationRowStatus,
  declarationStatus,
  exerciseDepositsCents,
  hasDrift,
  shownVatAmounts,
  urssafAmounts,
  urssafDefaultDueOn,
  urssafMonths,
  vatAmounts,
  vatEditLabel,
  vatFormTitle,
  vatPeriodAt,
  vatPeriodLabel,
  vatPeriodTitle,
  vatPeriods,
  type CurrentVatPeriod,
  type DeclarationRowStatus,
  type DeclarationStatus,
  type FrozenVatAmounts,
  type VatInvoiceLine,
  type VatPeriodKey,
  type VatRegimeTimeline,
} from "./declarations"

const NORMAL_MONTHLY: VatRegimeTimeline = {
  vatLiableSince: day("2027-01-01"),
  vatRegime: "REEL_NORMAL",
  vatRegimeSince: null,
  vatReturnFrequency: "MENSUELLE",
}
const SIMPLIFIED: VatRegimeTimeline = {
  vatLiableSince: day("2025-04-01"),
  vatRegime: "REEL_SIMPLIFIE",
  vatRegimeSince: null,
  vatReturnFrequency: null,
}
const EXEMPT: VatRegimeTimeline = {
  vatLiableSince: null,
  vatRegime: null,
  vatRegimeSince: null,
  vatReturnFrequency: null,
}

const FEBRUARY: VatPeriodKey = {
  kind: "CA3_MENSUELLE",
  periodStart: day("2027-02-01"),
  periodEnd: day("2027-02-28"),
}
const exerciseOf = (year: number): VatPeriodKey => ({
  kind: "CA12",
  periodStart: day(`${year}-01-01`),
  periodEnd: day(`${year}-12-31`),
})
const quarterOf = (start: string, end: string): VatPeriodKey => ({
  kind: "CA3_TRIMESTRIELLE",
  periodStart: day(start),
  periodEnd: day(end),
})
const FIRST_QUARTER = quarterOf("2027-01-01", "2027-03-31")
const depositOf = (month: string, end: string): VatPeriodKey => ({
  kind: "ACOMPTE_3514",
  periodStart: day(month),
  periodEnd: day(end),
})

const taxedInvoice = (overrides: Partial<VatInvoiceLine> = {}): VatInvoiceLine => ({
  paidOn: day("2027-01-20"),
  vatRateBp: 2000,
  vatBaseCents: null,
  htCents: 1170000,
  vatCents: 234000,
  ...overrides,
})

const purchaseVat = (selfAssessedCents: number, recoverableCents: number): PurchaseVat => ({
  ...NO_PURCHASE_VAT,
  selfAssessedCents,
  recoverableCents,
})

describe("declarationStatus", () => {
  it.each([
    ["no record", null, "A_DECLARER"],
    ["a record without a date", { declaredOn: null, debitedOn: null }, "A_DECLARER"],
    ["a declaration", { declaredOn: day("2027-03-20"), debitedOn: null }, "DECLAREE"],
    ["a debit", { declaredOn: day("2027-03-20"), debitedOn: day("2027-03-31") }, "PRELEVEE"],
  ])("reads %s", (_case, record, expected) => {
    expect(declarationStatus(record)).toBe(expected)
  })
})

describe("declarationRowStatus", () => {
  it.each<[string, DeclarationStatus, string | null, DeclarationRowStatus]>([
    ["a return to declare past its due date as late", "A_DECLARER", "2027-04-30", "EN_RETARD"],
    ["a return on its due day as still to declare", "A_DECLARER", "2027-05-02", "A_DECLARER"],
    ["a return without a due date as still to declare", "A_DECLARER", null, "A_DECLARER"],
    ["a declared return past its due date as declared", "DECLAREE", "2027-04-30", "DECLAREE"],
  ])("reads %s", (_case, status, dueOn, expected) => {
    const period = { status, dueOn: dueOn === null ? null : day(dueOn) }

    expect(declarationRowStatus(period, day("2027-05-02"))).toBe(expected)
  })
})

describe("vatPeriodLabel", () => {
  it.each<[string, VatPeriodKey, string]>([
    ["a CA12 by its exercise", exerciseOf(2027), "Exercice 2027"],
    ["a monthly CA3 by its month", JANUARY, "Janvier 2027"],
    ["a quarterly CA3 by its quarter", quarterOf("2027-04-01", "2027-06-30"), "T2 2027"],
    ["a deposit by its month", depositOf("2027-07-01", "2027-07-31"), "Acompte juillet 2027"],
  ])("names %s", (_case, period, expected) => {
    expect(vatPeriodLabel(period)).toBe(expected)
  })
})

describe("vatPeriodTitle", () => {
  it("names an instalment by its month alone, its kind being written below", () => {
    const period = depositOf("2026-12-01", "2026-12-31")

    const title = vatPeriodTitle(period)

    expect(title).toBe("Décembre 2026")
  })
})

describe("vatFormTitle", () => {
  it.each([
    ["CA12", "2027-01-01", "Modifier l'exercice 2027"],
    ["CA3_MENSUELLE", "2027-01-01", "Modifier janvier 2027"],
    ["CA3_TRIMESTRIELLE", "2027-04-01", "Modifier le T2 2027"],
    ["ACOMPTE_3514", "2027-07-01", "Modifier l'acompte de juillet 2027"],
  ] as const)("titles the form of a %s", (kind, start, expected) => {
    const period = { kind, periodStart: day(start), periodEnd: day(start) }

    expect(vatFormTitle(period)).toBe(expected)
  })
})

describe("vatEditLabel", () => {
  const RETURN = "Modifier la déclaration de TVA"

  it.each<[string, VatPeriodKey, string]>([
    ["a CA12 by its exercise", exerciseOf(2027), `${RETURN} de l'exercice 2027`],
    ["a monthly CA3 by its month", JANUARY, `${RETURN} de janvier 2027`],
    [
      "a month starting with a vowel",
      { ...JANUARY, periodStart: day("2027-10-01"), periodEnd: day("2027-10-31") },
      `${RETURN} d'octobre 2027`,
    ],
    [
      "a quarterly CA3 by its quarter",
      quarterOf("2027-01-01", "2027-03-31"),
      `${RETURN} du T1 2027`,
    ],
    [
      "a deposit by its month",
      depositOf("2027-07-01", "2027-07-31"),
      "Modifier l'acompte de TVA de juillet 2027",
    ],
  ])("names the edit of %s", (_case, period, expected) => {
    expect(vatEditLabel(period)).toBe(expected)
  })
})

describe("urssafMonths", () => {
  it("lists URSSAF months from the first active month to the last ended one", () => {
    const paid = [day("2027-02-27"), day("2027-02-15"), day("2027-04-02")]

    expect(urssafMonths(paid, [], day("2027-04-10"))).toEqual([
      day("2027-03-01"),
      day("2027-02-01"),
    ])
  })

  it("starts at a stored month older than any payment", () => {
    const months = urssafMonths([day("2027-02-15")], [day("2026-12-01")], day("2027-03-01"))

    expect(months).toEqual([day("2027-02-01"), day("2027-01-01"), day("2026-12-01")])
  })

  it("lists nothing without a payment nor a record", () => {
    expect(urssafMonths([], [], day("2027-04-10"))).toEqual([])
  })
})

describe("urssafDefaultDueOn", () => {
  it.each([
    ["2027-01-01", "2027-02-28"],
    ["2027-02-01", "2027-03-31"],
    ["2027-12-01", "2028-01-31"],
  ])("sets the due date of %s at the end of the next month", (month, dueOn) => {
    expect(urssafDefaultDueOn(day(month))).toEqual(day(dueOn))
  })
})

describe("urssafAmounts", () => {
  it("rounds revenue once and applies the rate", () => {
    const amounts = urssafAmounts([1170000, 1200000], { contributionRateBp: 2580 })

    expect(amounts).toEqual({
      revenueEuros: 23700,
      contributions: { kind: "computed", euros: 6115 },
    })
  })

  // 100,40 + 100,40 : 201 € d'un seul arrondi, 200 € si chaque facture s'arrondissait.
  it("rounds the sum of the invoices and not each invoice", () => {
    expect(urssafAmounts([10040, 10040], null).revenueEuros).toBe(201)
  })

  it("reports a missing rate instead of a zero contribution", () => {
    expect(urssafAmounts([1170000], null).contributions).toEqual({ kind: "rate_missing" })
  })
})

describe("vatPeriods", () => {
  it.each<[string, VatRegimeTimeline, VatPeriodKey[], string, VatPeriodKey[], boolean]>([
    [
      "a CA3 per ended month under the monthly normal regime",
      NORMAL_MONTHLY,
      [],
      "2027-03-10",
      [FEBRUARY, JANUARY],
      false,
    ],
    [
      "no quarterly CA3 before the quarter ends",
      { ...NORMAL_MONTHLY, vatReturnFrequency: "TRIMESTRIELLE" },
      [],
      "2027-03-31",
      [],
      false,
    ],
    [
      "a quarterly CA3 on the civil quarter, even when the regime starts within it",
      {
        ...NORMAL_MONTHLY,
        vatRegimeSince: day("2027-02-10"),
        vatReturnFrequency: "TRIMESTRIELLE",
      },
      [],
      "2027-04-01",
      [FIRST_QUARTER],
      false,
    ],
    [
      "the periods of the current regime only",
      { ...NORMAL_MONTHLY, vatRegimeSince: day("2027-02-01") },
      [],
      "2027-03-10",
      [FEBRUARY],
      false,
    ],
    [
      "the return before the deposit of the same day",
      { ...NORMAL_MONTHLY, vatRegimeSince: day("2027-02-01") },
      [{ ...FEBRUARY, kind: "ACOMPTE_3514" }, JANUARY],
      "2027-03-10",
      [FEBRUARY, { ...FEBRUARY, kind: "ACOMPTE_3514" }, JANUARY],
      false,
    ],
    [
      "an incomplete normal regime without its frequency",
      { ...NORMAL_MONTHLY, vatReturnFrequency: null },
      [],
      "2027-03-10",
      [],
      true,
    ],
    [
      "one CA12 per civil year under the simplified regime",
      SIMPLIFIED,
      [],
      "2027-01-10",
      [exerciseOf(2026), exerciseOf(2025)],
      false,
    ],
    [
      "a quarterly CA3 instead of the CA12 once the simplified regime is abolished",
      { ...SIMPLIFIED, vatLiableSince: day("2026-06-01") },
      [],
      "2028-01-10",
      [
        quarterOf("2027-10-01", "2027-12-31"),
        quarterOf("2027-07-01", "2027-09-30"),
        quarterOf("2027-04-01", "2027-06-30"),
        FIRST_QUARTER,
        exerciseOf(2026),
      ],
      false,
    ],
    [
      "no CA12 for a simplified regime entered after its abolition",
      { ...SIMPLIFIED, vatLiableSince: day("2027-02-01") },
      [],
      "2027-04-01",
      [FIRST_QUARTER],
      false,
    ],
    ["nothing under the exemption", EXEMPT, [], "2028-01-10", [], false],
    [
      "a stored period outside the rules once, next to a stored derived one",
      NORMAL_MONTHLY,
      [depositOf("2026-07-01", "2026-07-31"), JANUARY],
      "2027-03-10",
      [FEBRUARY, JANUARY, depositOf("2026-07-01", "2026-07-31")],
      false,
    ],
  ])("lists %s", (_case, regime, stored, today, periods, regimeIncomplete) => {
    expect(vatPeriods(regime, stored, day(today))).toMatchObject({ periods, regimeIncomplete })
  })
})

describe("vatPeriodAt", () => {
  const quarterly: VatRegimeTimeline = { ...NORMAL_MONTHLY, vatReturnFrequency: "TRIMESTRIELLE" }
  const march: VatPeriodKey = {
    kind: "CA3_MENSUELLE",
    periodStart: day("2027-03-01"),
    periodEnd: day("2027-03-31"),
  }

  it.each<[string, VatRegimeTimeline, string, VatPeriodKey]>([
    ["the month under monthly returns", NORMAL_MONTHLY, "2027-03-15", march],
    ["the civil quarter under quarterly returns", quarterly, "2027-03-15", FIRST_QUARTER],
    [
      "the whole quarter of a regime starting inside it",
      { ...quarterly, vatLiableSince: day("2027-02-10") },
      "2027-02-10",
      FIRST_QUARTER,
    ],
    ["the exercise under the simplified regime", SIMPLIFIED, "2026-12-31", exerciseOf(2026)],
    ["the quarter once the simplified regime ends", SIMPLIFIED, "2027-01-01", FIRST_QUARTER],
  ])("returns %s", (_case, regime, today, period) => {
    const current = vatPeriodAt(regime, day(today))

    expect(current).toEqual(period)
  })

  it.each<[string, VatRegimeTimeline]>([
    ["under the exemption", EXEMPT],
    ["without a return frequency", { ...NORMAL_MONTHLY, vatReturnFrequency: null }],
    ["before the regime starts", { ...NORMAL_MONTHLY, vatRegimeSince: day("2027-04-01") }],
  ])("has no current period %s", (_case, regime) => {
    const current = vatPeriodAt(regime, day("2027-03-15"))

    expect(current).toBeNull()
  })
})

describe("vatAmounts", () => {
  it("computes the base, collected and payable VAT of a CA3", () => {
    const invoices = [
      taxedInvoice(),
      taxedInvoice({ vatRateBp: null, htCents: 500000, vatCents: 0 }),
      taxedInvoice({ paidOn: day("2027-02-01") }),
    ]

    const amounts = vatAmounts(
      JANUARY,
      invoices,
      { otherDeductibleCents: 20000, depositCents: null },
      [],
      NO_PURCHASE_VAT,
    )

    expect(amounts).toEqual({
      baseCents: 1170000,
      collectedCents: 234000,
      selfAssessedCents: 0,
      purchaseVatCents: 0,
      deductibleCents: 20000,
      depositsImputedCents: 0,
      payableCents: 214000,
    })
  })

  it("counts the taxable base of a mixed invoice and of a reverse charge", () => {
    const invoices = [
      taxedInvoice({ vatBaseCents: 500000, vatCents: 100000 }),
      taxedInvoice({ vatRateBp: 0, htCents: 300000, vatCents: 0 }),
    ]

    expect(vatAmounts(JANUARY, invoices, null, [], NO_PURCHASE_VAT)).toMatchObject({
      baseCents: 800000,
      collectedCents: 100000,
    })
  })

  it("keeps the deposits of its exercise for a CA12 only", () => {
    const stored = [
      { ...depositOf("2026-07-01", "2026-07-31"), depositCents: 100000 },
      { ...depositOf("2025-12-01", "2025-12-31"), depositCents: 70000 },
      { ...JANUARY, depositCents: null },
    ]

    expect(exerciseDepositsCents(exerciseOf(2026), stored)).toEqual([100000])
    expect(exerciseDepositsCents(depositOf("2026-07-01", "2026-07-31"), stored)).toEqual([])
  })

  it("imputes the deposits of its exercise in a CA12", () => {
    const invoices = [
      taxedInvoice({ paidOn: day("2026-05-10"), htCents: 1950000, vatCents: 390000 }),
    ]

    expect(vatAmounts(exerciseOf(2026), invoices, null, [100000], NO_PURCHASE_VAT)).toMatchObject({
      depositsImputedCents: 100000,
      payableCents: 290000,
    })
  })

  it("adds the self-assessed VAT and deducts purchases and other VAT", () => {
    const invoices = [taxedInvoice({ htCents: 1200000, vatCents: 240000 })]
    const record = { otherDeductibleCents: 5000, depositCents: null }

    const amounts = vatAmounts(JANUARY, invoices, record, [], purchaseVat(2160, 2160))

    expect(amounts).toMatchObject({
      selfAssessedCents: 2160,
      purchaseVatCents: 2160,
      deductibleCents: 7160,
      payableCents: 235000,
    })
  })

  it("returns a signed credit", () => {
    const record = { otherDeductibleCents: 200000, depositCents: null }

    const amounts = vatAmounts(JANUARY, [taxedInvoice()], record, [], purchaseVat(0, 50000))

    expect(amounts.payableCents).toBe(-16000)
  })

  it("makes a deposit payable for its own amount, whatever was paid in its month", () => {
    const deposit = depositOf("2027-01-01", "2027-01-31")
    const record = { otherDeductibleCents: null, depositCents: 100000 }

    expect(vatAmounts(deposit, [taxedInvoice()], record, [], NO_PURCHASE_VAT)).toEqual({
      baseCents: 0,
      collectedCents: 0,
      selfAssessedCents: 0,
      purchaseVatCents: 0,
      deductibleCents: 0,
      depositsImputedCents: 0,
      payableCents: 100000,
    })
  })
})

describe("hasDrift", () => {
  it.each([
    ["the same revenue", { revenueEuros: 23700 }, { revenueEuros: 23700 }, false],
    ["another revenue", { revenueEuros: 23700 }, { revenueEuros: 11700 }, true],
    [
      "another collected VAT on the same base",
      { baseCents: 1170000, collectedCents: 234000 },
      { baseCents: 1170000, collectedCents: 117000 },
      true,
    ],
    ["amounts never frozen", { revenueEuros: null }, { revenueEuros: 11700 }, false],
    [
      "another self-assessed VAT of the purchases",
      { selfAssessedCents: 0, purchaseVatCents: 20000 },
      { selfAssessedCents: 2160, purchaseVatCents: 20000 },
      true,
    ],
    [
      "another recoverable VAT of the purchases",
      { selfAssessedCents: 0, purchaseVatCents: 20000 },
      { selfAssessedCents: 0, purchaseVatCents: 18000 },
      true,
    ],
  ])("compares %s", (_case, frozen, current, expected) => {
    expect(hasDrift(frozen, current)).toBe(expected)
  })
})

describe("shownVatAmounts", () => {
  const current = (overrides: Partial<CurrentVatPeriod> = {}): CurrentVatPeriod => ({
    baseCents: 1200000,
    collectedCents: 240000,
    selfAssessedCents: 0,
    selfAssessedBaseCents: 0,
    purchaseVatCents: 0,
    deductibleCents: 0,
    depositsImputedCents: 0,
    payableCents: 240000,
    equipmentCents: 0,
    lateCents: 0,
    purchases: [],
    ...overrides,
  })
  const declared = (selfAssessedCents: number, purchaseVatCents: number): FrozenVatAmounts => ({
    baseCents: 1200000,
    collectedCents: 240000,
    selfAssessedCents,
    purchaseVatCents,
  })

  it("reads a record older than the purchases with its never frozen amounts as current", () => {
    const frozen = {
      baseCents: 1200000,
      collectedCents: 240000,
      selfAssessedCents: null,
      purchaseVatCents: null,
    }

    const shown = shownVatAmounts("CA3_MENSUELLE", current(), frozen, 20000)

    expect(shown).toMatchObject({
      selfAssessedCents: 0,
      purchaseVatCents: 0,
      deductibleCents: 20000,
      payableCents: 220000,
      drift: null,
    })
  })

  it("keeps the self-assessed base while only a billed purchase drifts", () => {
    const today = current({
      selfAssessedCents: 2160,
      selfAssessedBaseCents: 10800,
      purchaseVatCents: 20160,
      equipmentCents: 18000,
      lateCents: 2160,
      purchases: ["screen", "hosting"],
    })

    const shown = shownVatAmounts("CA3_MENSUELLE", today, declared(2160, 22160), null)

    expect(shown).toMatchObject({
      selfAssessedBaseCents: 10800,
      purchaseVatCents: 22160,
      equipmentCents: 0,
      lateCents: 0,
      deductibleCents: 22160,
      payableCents: 220000,
      drift: { currentSelfAssessedCents: 2160, currentPurchaseVatCents: 20160 },
    })
  })

  it("drops the self-assessed base once the self-assessed VAT drifts", () => {
    const today = current({
      selfAssessedCents: 1000,
      selfAssessedBaseCents: 5000,
      purchaseVatCents: 1000,
      purchases: ["hosting"],
    })

    const shown = shownVatAmounts("CA3_MENSUELLE", today, declared(2160, 2160), null)

    expect(shown).toMatchObject({
      selfAssessedCents: 2160,
      selfAssessedBaseCents: 0,
      drift: { currentSelfAssessedCents: 1000 },
    })
  })

  it("makes a deposit payable for its own amount, without any deductible VAT", () => {
    const today = current({ baseCents: 0, collectedCents: 0, payableCents: 100000 })
    const frozen = {
      baseCents: null,
      collectedCents: null,
      selfAssessedCents: null,
      purchaseVatCents: null,
    }

    const shown = shownVatAmounts("ACOMPTE_3514", today, frozen, null)

    expect(shown).toMatchObject({ deductibleCents: null, payableCents: 100000, drift: null })
  })
})
