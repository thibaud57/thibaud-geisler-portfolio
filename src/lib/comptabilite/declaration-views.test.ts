import { describe, expect, it } from "vitest"

import { formatEuroCents, formatEuros } from "@/lib/currency"
import { isoDayToDate as day } from "@/lib/date-time"
import { invoiceIdSchema } from "@/lib/ids"

import {
  contributionsDisplayOf,
  deductibleFigure,
  deductibleParts,
  selfAssessedFigure,
  selfAssessedText,
  typedPayableCents,
  urssafClearKind,
  urssafGroupMeta,
  urssafTotals,
  vatClearKind,
  vatDrift,
  vatGroupMeta,
  vatTotals,
} from "./declaration-views"
import type { Contributions } from "./declarations"

const INVOICE = { id: invoiceIdSchema.parse("invoice"), number: "F202702-1" }

const month = (isoDay: string, invoices: (typeof INVOICE)[] = []) => ({
  month: day(isoDay),
  invoices,
})

const computed = (euros: number): Contributions => ({ kind: "computed", euros })
const RATE_MISSING: Contributions = { kind: "rate_missing" }

describe("urssafClearKind", () => {
  it("drops the oldest month from the list when no invoice brings it back", () => {
    const oldest = month("2027-01-01")

    const kind = urssafClearKind(oldest, [month("2027-02-01", [INVOICE]), oldest])

    expect(kind).toBe("empty_month")
  })

  it("keeps the row of the oldest month when it has an invoice", () => {
    const oldest = month("2027-01-01", [INVOICE])

    const kind = urssafClearKind(oldest, [month("2027-02-01"), oldest])

    expect(kind).toBe("derived")
  })

  it("keeps the row of a later month without any invoice", () => {
    const later = month("2027-02-01")

    const kind = urssafClearKind(later, [later, month("2027-01-01", [INVOICE])])

    expect(kind).toBe("derived")
  })
})

describe("contributionsDisplayOf", () => {
  const RATE = { contributionRateBp: 2560, withAcre: false }

  it.each([
    ["shows an amount with its rate", computed(256), RATE, "with_rate"],
    ["shows a frozen amount alone without a current rate", computed(256), null, "amount_only"],
    ["leaves empty a period declared before its rate", RATE_MISSING, RATE, "absent"],
    ["warns of a missing rate when neither is known", RATE_MISSING, null, "missing_rate"],
  ] as const)("%s", (_case, contributions, appliedRate, expected) => {
    expect(contributionsDisplayOf({ contributions, appliedRate })).toBe(expected)
  })
})

describe("urssafTotals", () => {
  it("sums the revenue of every month and the known contributions", () => {
    const totals = urssafTotals([
      { revenueEuros: 1000, contributions: computed(256) },
      { revenueEuros: 500, contributions: RATE_MISSING },
    ])

    expect(totals).toEqual({ revenueEuros: 1500, contributionsEuros: 256 })
  })

  it("leaves the contributions empty when no month has a rate", () => {
    const totals = urssafTotals([{ revenueEuros: 500, contributions: RATE_MISSING }])

    expect(totals).toEqual({ revenueEuros: 500, contributionsEuros: null })
  })
})

describe("urssafGroupMeta", () => {
  it("counts the periods and gives their revenue and contributions", () => {
    const meta = urssafGroupMeta([
      { revenueEuros: 1000, contributions: computed(256) },
      { revenueEuros: 0, contributions: computed(0) },
    ])

    expect(meta).toBe(
      `2 périodes · ${formatEuros(1000)} de CA · ${formatEuros(256)} de cotisations`,
    )
  })

  it("leaves the contributions out when no month has a rate", () => {
    const meta = urssafGroupMeta([{ revenueEuros: 500, contributions: RATE_MISSING }])

    expect(meta).toBe(`1 période · ${formatEuros(500)} de CA`)
  })
})

const MONTHLY_RETURN = {
  kind: "CA3_MENSUELLE",
  baseCents: 1_170_000,
  collectedCents: 234_000,
  deductibleCents: 20_000,
  payableCents: 214_000,
} as const
const DEPOSIT = {
  kind: "ACOMPTE_3514",
  baseCents: 0,
  collectedCents: 0,
  deductibleCents: null,
  payableCents: 100_000,
} as const

describe("vatClearKind", () => {
  it.each([
    ["takes a deposit off its CA12", { kind: "ACOMPTE_3514", derived: false }, "deposit"],
    ["keeps a return of the current regime", { kind: "CA12", derived: true }, "derived_vat"],
    ["drops a period outside the current regime", { kind: "CA12", derived: false }, "stored"],
  ] as const)("%s", (_case, period, expected) => {
    expect(vatClearKind(period)).toBe(expected)
  })
})

describe("vatTotals", () => {
  it("adds a deposit to the payable total only", () => {
    const totals = vatTotals([MONTHLY_RETURN, DEPOSIT])

    expect(totals).toEqual({
      baseCents: 1_170_000,
      collectedCents: 234_000,
      deductibleCents: 20_000,
      payableCents: 314_000,
    })
  })

  it("leaves a column empty when no period carries it", () => {
    const totals = vatTotals([DEPOSIT])

    expect(totals).toEqual({
      baseCents: null,
      collectedCents: null,
      deductibleCents: null,
      payableCents: 100_000,
    })
  })

  it("sums the composed deductible VAT of the returns that carry one", () => {
    const periods = [21_480, null, 1_500].map((deductibleCents) => ({
      ...MONTHLY_RETURN,
      deductibleCents,
    }))

    const totals = vatTotals(periods)

    expect(totals.deductibleCents).toBe(22_980)
  })
})

describe("deductibleParts", () => {
  const equipment = `${formatEuros(165)} de matériel`
  const late = `${formatEuros(15)} de rattrapage`

  it.each([
    ["stays empty without any deductible VAT", null, 0, 0, null],
    ["gives a zero that was entered", 0, 0, 0, formatEuros(0)],
    ["gives the total alone without detail", 21_500, 0, 0, formatEuros(215)],
    ["names the equipment share", 21_500, 16_500, 0, `${formatEuros(215)} (dont ${equipment})`],
    ["names the catch-up share", 3_000, 0, 1_500, `${formatEuros(30)} (dont ${late})`],
    [
      "names both shares",
      23_000,
      16_500,
      1_500,
      `${formatEuros(230)} (dont ${equipment}, ${late})`,
    ],
  ])("%s", (_case, deductibleCents, equipmentCents, lateCents, expected) => {
    const parts = deductibleParts({ deductibleCents, equipmentCents, lateCents })

    expect(parts).toBe(expected)
  })
})

describe("vatGroupMeta", () => {
  it("counts the returns and gives what is left to pay", () => {
    const meta = vatGroupMeta([MONTHLY_RETURN, DEPOSIT])

    expect(meta).toBe(`2 déclarations · ${formatEuroCents(314_000)} à reverser`)
  })

  it("keeps a credit signed", () => {
    const meta = vatGroupMeta([{ ...MONTHLY_RETURN, payableCents: -6000 }])

    expect(meta).toBe(`1 déclaration · ${formatEuroCents(-6000)} à reverser`)
  })
})

describe("typedPayableCents", () => {
  const exercise = {
    collectedCents: 234_000,
    selfAssessedCents: 0,
    purchaseVatCents: 0,
    depositsImputedCents: 100_000,
  }

  it.each([
    ["a dot", "200.50", 113_950],
    ["a comma", "200,50", 113_950],
    ["a trailing separator", "200,", 114_000],
    ["a lone separator", ",", 134_000],
    ["an empty field", "", 134_000],
    ["more than the collected VAT", "3000", -166_000],
  ])("reads %s", (_case, typed, expected) => {
    expect(typedPayableCents(typed, exercise)).toBe(expected)
  })

  it.each([
    ["with the other deductible VAT typed", "50", 235_000],
    ["while that field is empty", "", 240_000],
  ])("previews the amount due of a month with purchases %s", (_case, typed, expected) => {
    const month = {
      collectedCents: 240_000,
      selfAssessedCents: 2_160,
      purchaseVatCents: 2_160,
      depositsImputedCents: 0,
    }

    const preview = typedPayableCents(typed, month)

    expect(preview).toBe(expected)
  })
})

describe("vatDrift", () => {
  const wholeEuros = (cents: number) => formatEuros(cents / 100)

  it.each([
    ["there is no drift", undefined],
    ["this figure has not moved", 100_000],
  ])("says nothing when %s", (_case, currentCents) => {
    expect(vatDrift(100_000, currentCents, formatEuroCents)).toBeNull()
  })

  it("gives both amounts in the format of the view", () => {
    const drift = vatDrift(1_170_000, 2_340_000, wholeEuros)

    expect(drift).toEqual({ declared: formatEuros(11_700), current: formatEuros(23_400) })
  })

  it("gives both to the cent when the view rounds them alike", () => {
    const drift = vatDrift(100_000, 100_020, wholeEuros)

    expect(drift).toEqual({
      declared: formatEuroCents(100_000),
      current: formatEuroCents(100_020),
    })
  })
})

const driftOf = (currentSelfAssessedCents: number, currentPurchaseVatCents: number) => ({
  currentBaseCents: 0,
  currentCollectedCents: 0,
  currentSelfAssessedCents,
  currentPurchaseVatCents,
})

describe("selfAssessedFigure", () => {
  it.each([
    ["leaves empty a period without self-assessed VAT", 0, null, null],
    ["leaves empty a zero that the purchases still give", 0, driftOf(0, 100), null],
    [
      "compares a declared zero with the VAT the purchases give today",
      0,
      driftOf(2_160, 2_160),
      { declaredCents: 0, currentCents: 2_160 },
    ],
    ["shows a declared amount", 2_160, null, { declaredCents: 2_160, currentCents: undefined }],
  ])("%s", (_case, selfAssessedCents, drift, expected) => {
    const figure = selfAssessedFigure({ selfAssessedCents, drift })

    expect(figure).toEqual(expected)
  })
})

describe("deductibleFigure", () => {
  it.each([
    ["leaves empty a period without purchase nor entry", null, null, null, null],
    ["shows a zero", 0, 0, null, { declaredCents: 0, currentCents: undefined }],
    [
      "adds the other deductible VAT to what the purchases give today",
      25_000,
      5_000,
      driftOf(0, 18_000),
      { declaredCents: 25_000, currentCents: 23_000 },
    ],
  ])("%s", (_case, deductibleCents, otherDeductibleCents, drift, expected) => {
    const figure = deductibleFigure({ deductibleCents, otherDeductibleCents, drift })

    expect(figure).toEqual(expected)
  })
})

describe("selfAssessedText", () => {
  it.each([
    ["gives the base under the amount", 10_800, `${formatEuros(21.6)} (base ${formatEuros(108)})`],
    ["keeps quiet about a base the purchases no longer give", 0, formatEuros(21.6)],
  ])("%s", (_case, selfAssessedBaseCents, expected) => {
    const text = selfAssessedText({ selfAssessedCents: 2_160, selfAssessedBaseCents })

    expect(text).toBe(expected)
  })
})
