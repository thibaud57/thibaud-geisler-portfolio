import { describe, expect, it } from "vitest"

import { formatEuroCents, formatEuros } from "@/lib/currency"
import { isoDayToDate as day } from "@/lib/date-time"
import { invoiceIdSchema } from "@/lib/ids"

import {
  contributionsDisplayOf,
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
      `2 périodes · ${formatEuros(1000)} déclarés · ${formatEuros(256)} de cotisations`,
    )
  })

  it("leaves the contributions out when no month has a rate", () => {
    const meta = urssafGroupMeta([{ revenueEuros: 500, contributions: RATE_MISSING }])

    expect(meta).toBe(`1 période · ${formatEuros(500)} déclarés`)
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
  const exercise = { collectedCents: 234_000, depositsImputedCents: 100_000 }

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
