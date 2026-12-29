import { describe, expect, it } from "vitest"

import type { DatedRate } from "@/lib/comptabilite/accounting-rates"
import { urssafAmounts } from "@/lib/comptabilite/declarations"
import { invoiceAmounts } from "@/lib/comptabilite/invoice-amounts"
import { isoDayToDate } from "@/lib/date-time"
import { adminInvoice, adminUrssafPeriod, adminVatPeriod, month } from "@/testing/comptabilite"
import { rateWithCeiling, TODAY } from "@/testing/finances"

import {
  formatRunway,
  receivables,
  runwayMonths,
  setAside,
  thresholds,
  type SetAsideInput,
  type ThresholdKey,
} from "./treasury"

const RATE: DatedRate = rateWithCeiling()

const FEBRUARY = {
  kind: "CA3_MENSUELLE",
  periodStart: isoDayToDate("2027-02-01"),
  periodEnd: isoDayToDate("2027-02-28"),
} as const

const MARCH = {
  kind: "CA3_MENSUELLE",
  periodStart: isoDayToDate("2027-03-01"),
  periodEnd: isoDayToDate("2027-03-31"),
} as const

function paidInvoice(id: string, paidOn: string, htEuros: number, rate: DatedRate | null = RATE) {
  const line = {
    unit: "JOUR",
    quantity: 1,
    dailyRate: htEuros,
    vatRateBp: 2000,
    vatBaseCents: null,
  } as const
  return adminInvoice({
    id,
    ...line,
    paidOn: isoDayToDate(paidOn),
    status: "PAYEE",
    amounts: invoiceAmounts(line, rate),
    appliedRate: rate,
  })
}

const marchMonth = (paidHtCents: readonly number[], rate: DatedRate | null = RATE) => ({
  month: month("2027-03"),
  ...urssafAmounts(paidHtCents, rate),
})

// La situation de départ du spec.
function startingSituation(overrides: Partial<SetAsideInput> = {}): SetAsideInput {
  return {
    invoices: [
      paidInvoice("january", "2027-01-20", 10_000),
      paidInvoice("february", "2027-02-20", 8_000),
    ],
    urssafPeriods: [
      adminUrssafPeriod(),
      adminUrssafPeriod({
        month: month("2027-01"),
        status: "PRELEVEE",
        revenueEuros: 10_000,
        contributions: { kind: "computed", euros: 2_500 },
      }),
    ],
    currentMonth: marchMonth([]),
    vatPeriods: [
      adminVatPeriod({ ...FEBRUARY, payableCents: 160_000 }),
      adminVatPeriod({ payableCents: 200_000 }),
    ],
    currentVat: { ...MARCH, payableCents: 0 },
    vatRegimeIncomplete: false,
    ...overrides,
  }
}

describe("setAside", () => {
  it("sets aside the starting situation", () => {
    const input = startingSituation()

    const result = setAside(input, TODAY)

    expect(result).toEqual({
      taxCents: 36_000,
      taxBaseCents: 1_800_000,
      taxRateBp: 200,
      urssafCents: 200_000,
      urssafMonths: [month("2027-02")],
      urssafCurrentMonth: false,
      vatCents: 360_000,
      vatPeriodCount: 2,
      totalCents: 596_000,
      gaps: [],
    })
  })

  it("counts only invoices paid this year for the tax", () => {
    const input = startingSituation({
      invoices: [
        paidInvoice("last-year", "2026-12-31", 5_000),
        paidInvoice("january", "2027-01-01", 10_000),
        adminInvoice({ id: "unpaid" }),
      ],
    })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({ taxCents: 20_000, taxBaseCents: 1_000_000, gaps: [] })
  })

  it("names no tax rate when several applied this year", () => {
    const input = startingSituation({
      invoices: [
        paidInvoice("january", "2027-01-20", 10_000),
        paidInvoice("february", "2027-02-20", 8_000, { ...RATE, taxProvisionRateBp: 100 }),
      ],
    })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({ taxCents: 28_000, taxRateBp: null })
  })

  it("flags an invoice paid without a tax rate", () => {
    const input = startingSituation({
      invoices: [
        paidInvoice("january", "2027-01-20", 10_000),
        paidInvoice("february", "2027-02-20", 8_000, null),
      ],
    })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({
      taxCents: 20_000,
      taxBaseCents: 1_000_000,
      taxRateBp: 200,
      gaps: ["tax_rate"],
    })
  })

  it("adds the current month to the unpaid URSSAF periods", () => {
    const input = startingSituation({ currentMonth: marchMonth([1_000_000]) })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({
      urssafCents: 450_000,
      urssafMonths: [month("2027-02")],
      urssafCurrentMonth: true,
    })
  })

  it.each([
    {
      stored: "stored",
      status: "A_DECLARER",
      urssafCents: 450_000,
      urssafMonths: ["2027-02", "2027-03"],
    },
    { stored: "debited", status: "PRELEVEE", urssafCents: 200_000, urssafMonths: ["2027-02"] },
  ] as const)(
    "does not add a current month already $stored",
    ({ status, urssafCents, urssafMonths }) => {
      const input = startingSituation({
        urssafPeriods: [
          adminUrssafPeriod({
            month: month("2027-03"),
            status,
            contributions: { kind: "computed", euros: 2_500 },
          }),
          adminUrssafPeriod(),
        ],
        currentMonth: marchMonth([1_000_000]),
      })

      const result = setAside(input, TODAY)

      expect(result).toMatchObject({
        urssafCents,
        urssafMonths: urssafMonths.map(month),
        urssafCurrentMonth: false,
      })
    },
  )

  it("flags a month without a contribution rate", () => {
    const input = startingSituation({ currentMonth: marchMonth([1_000_000], null) })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({
      urssafCents: 200_000,
      urssafCurrentMonth: true,
      gaps: ["urssaf_rate"],
    })
  })

  it("ignores a missing contribution rate on a month without revenue", () => {
    const input = startingSituation({
      urssafPeriods: [
        adminUrssafPeriod({ revenueEuros: 0, contributions: { kind: "rate_missing" } }),
      ],
      currentMonth: marchMonth([], null),
    })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({
      urssafCents: 0,
      urssafMonths: [],
      urssafCurrentMonth: false,
      gaps: [],
    })
  })

  it("adds the current VAT period", () => {
    const input = startingSituation({ currentVat: { ...MARCH, payableCents: 200_000 } })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({ vatCents: 560_000, vatPeriodCount: 3 })
  })

  it("floors a credit period at zero", () => {
    const input = startingSituation({
      vatPeriods: [
        adminVatPeriod({ ...FEBRUARY, payableCents: -50_000 }),
        adminVatPeriod({ payableCents: 200_000 }),
      ],
      currentVat: { ...MARCH, payableCents: -10_000 },
    })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({ vatCents: 200_000, vatPeriodCount: 1 })
  })

  it.each([
    {
      title: "counts a stored current period once",
      status: "A_DECLARER",
      vatCents: 200_000,
      vatPeriodCount: 1,
    },
    {
      title: "does not add a current VAT period already debited",
      status: "PRELEVEE",
      vatCents: 0,
      vatPeriodCount: 0,
    },
  ] as const)("$title", ({ status, vatCents, vatPeriodCount }) => {
    const input = startingSituation({
      vatPeriods: [adminVatPeriod({ ...MARCH, status, payableCents: 200_000 })],
      currentVat: { ...MARCH, payableCents: 200_000 },
    })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({ vatCents, vatPeriodCount })
  })

  it("flags a regime without frequency", () => {
    const input = startingSituation({
      vatPeriods: [],
      currentVat: null,
      vatRegimeIncomplete: true,
    })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({ vatCents: 0, gaps: ["vat_regime"] })
  })

  it("leaves out debited periods", () => {
    const input = startingSituation({
      urssafPeriods: [
        adminUrssafPeriod({ status: "PRELEVEE", contributions: { kind: "rate_missing" } }),
      ],
      vatPeriods: [adminVatPeriod({ status: "PRELEVEE" })],
    })

    const result = setAside(input, TODAY)

    expect(result).toMatchObject({
      urssafCents: 0,
      urssafMonths: [],
      vatCents: 0,
      vatPeriodCount: 0,
      gaps: [],
    })
  })
})

describe("runwayMonths", () => {
  it("rounds the runway to the nearest tenth", () => {
    const text = formatRunway(runwayMonths(4_010_000, 200_000) ?? 0)

    expect(text).toBe("20,1 mois")
  })

  it("always writes one decimal", () => {
    const text = formatRunway(21.02)

    expect(text).toBe("21,0 mois")
  })

  it("has no runway without a vital minimum", () => {
    const months = runwayMonths(4_010_000, 0)

    expect(months).toBeNull()
  })

  it("is zero when nothing is available", () => {
    const months = runwayMonths(-10_000, 200_000)

    expect(months).toBe(0)
  })
})

describe("receivables", () => {
  const unpaid = (number: string, dueOn: string, htCents: number, ttcCents: number | null) =>
    adminInvoice({
      id: number,
      number,
      dueOn: isoDayToDate(dueOn),
      amounts: { ...adminInvoice({ id: number }).amounts, htCents, ttcCents },
    })

  it("totals unpaid invoices with or without VAT", () => {
    const invoices = [
      unpaid("F202702-2", "2027-04-01", 1_000_000, 1_200_000),
      unpaid("F202702-3", "2027-04-02", 500_000, null),
      paidInvoice("paid", "2027-02-20", 8_000),
    ]

    const result = receivables(invoices, TODAY)

    expect(result).toMatchObject({
      count: 2,
      totalCents: 1_700_000,
      invoices: [
        { id: "F202702-2", number: "F202702-2" },
        { id: "F202702-3", number: "F202702-3" },
      ],
    })
  })

  it("lists unpaid invoices from the oldest due date", () => {
    const invoices = [
      unpaid("F202702-2", "2027-03-10", 100_000, null),
      unpaid("F202702-3", "2027-04-01", 100_000, null),
      unpaid("F202701-1", "2027-01-29", 100_000, null),
    ]

    const result = receivables(invoices, TODAY)

    expect(result.invoices.map(({ number }) => number)).toEqual([
      "F202701-1",
      "F202702-2",
      "F202702-3",
    ])
  })

  it.each([
    {
      title: "measures the oldest delay",
      invoices: [
        unpaid("F202702-2", "2027-03-10", 100_000, null),
        unpaid("F202701-1", "2027-01-29", 100_000, null),
      ],
      days: 45,
    },
    {
      title: "has no delay when nothing is overdue",
      invoices: [unpaid("F202702-2", "2027-03-15", 100_000, null)],
      days: 0,
    },
  ])("$title", ({ invoices, days }) => {
    const result = receivables(invoices, TODAY)

    expect(result.oldestLateDays).toBe(days)
  })

  it("returns the last payment", () => {
    const invoices = [
      paidInvoice("january", "2027-01-20", 10_000),
      adminInvoice({ id: "latest", number: "F202702-1", paidOn: isoDayToDate("2027-02-20") }),
    ]

    const result = receivables(invoices, TODAY)

    expect(result.lastPaid).toEqual({ number: "F202702-1", paidOn: isoDayToDate("2027-02-20") })
  })
})

describe("thresholds", () => {
  type Input = Parameters<typeof thresholds>[0]

  const thresholdOf = (wanted: ThresholdKey, overrides: Partial<Input> = {}) =>
    thresholds(
      {
        runwayMonths: 21,
        provisionCents: 600_000,
        setAsideCents: 596_000,
        oldestLateDays: 0,
        signedPhases: [],
        ...overrides,
      },
      TODAY,
    ).find(({ key }) => key === wanted)

  const phase = (startDate: string, endDate: string) => ({
    startDate: isoDayToDate(startDate),
    endDate: isoDayToDate(endDate),
  })

  it.each([
    { title: "crosses the runway threshold at 5.96 months", months: 5.96, ok: false },
    { title: "holds the runway threshold at six months", months: 6, ok: true },
    { title: "holds the runway threshold without a measure", months: null, ok: true },
  ])("$title", ({ months, ok }) => {
    const threshold = thresholdOf("runway", { runwayMonths: months })

    expect(threshold?.ok).toBe(ok)
  })

  it("says how much provision is missing", () => {
    const threshold = thresholdOf("provision", { provisionCents: 500_000 })

    expect(threshold).toMatchObject({
      ok: false,
      heldCents: 500_000,
      dueCents: 596_000,
      missingCents: 96_000,
    })
  })

  it("holds the provision threshold when it covers the set aside share", () => {
    const threshold = thresholdOf("provision", { provisionCents: 596_000 })

    expect(threshold?.ok).toBe(true)
  })

  it.each([
    [30, true],
    [31, false],
  ])("crosses the late invoice threshold above thirty days (%i days)", (oldestLateDays, ok) => {
    const threshold = thresholdOf("late_invoice", { oldestLateDays })

    expect(threshold?.ok).toBe(ok)
  })

  it.each([
    {
      title: "needs a signed phase covering the day two months ahead",
      signedPhases: [phase("2027-01-01", "2027-05-31"), phase("2027-04-01", "2027-06-30")],
      expected: { ok: true, signedUntil: isoDayToDate("2027-06-30") },
    },
    {
      title: "reads the signature up to the latest signed phase",
      signedPhases: [phase("2027-01-01", "2027-05-31"), phase("2027-06-01", "2027-09-30")],
      expected: { ok: true, signedUntil: isoDayToDate("2027-09-30") },
    },
    {
      title: "crosses the signed mission threshold when the only phase starts later",
      signedPhases: [phase("2027-06-01", "2027-09-30")],
      expected: { ok: false, signedUntil: null, ahead: isoDayToDate("2027-05-15") },
    },
    {
      title: "crosses the signed mission threshold when every phase ends sooner",
      signedPhases: [phase("2027-01-01", "2027-04-30")],
      expected: { ok: false, signedUntil: null },
    },
  ])("$title", ({ signedPhases, expected }) => {
    const threshold = thresholdOf("signed_mission", { signedPhases })

    expect(threshold).toMatchObject(expected)
  })
})
