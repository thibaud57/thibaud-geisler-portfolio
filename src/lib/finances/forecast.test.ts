import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { opportunityIdSchema } from "@/lib/ids"
import { sum } from "@/lib/sum"
import { adminReport, CLIENT, month } from "@/testing/comptabilite"
import { forecastInput, forecastInvoice, forecastPhase, TODAY, year2027 } from "@/testing/finances"

import {
  cumulative,
  forecastFooter,
  forecastIndicators,
  forecastYear,
  forecastYears,
  projectedDays,
  weekdaysBetween,
  type ForecastInput,
} from "./forecast"

// Le mois de 2027 lu seul, janvier valant 1.
const monthOf2027 = (rank: number, overrides: Partial<ForecastInput> = {}) =>
  year2027(overrides)[rank - 1]

const adjustment = (value: string, days: number, dailyRate = 650) => ({
  month: month(value),
  days,
  dailyRate,
  notes: null,
})

const otherMission = opportunityIdSchema.parse("other")

describe("weekdaysBetween", () => {
  it("counts weekdays of the first half of 2027", () => {
    const counts = [1, 2, 3, 4, 5, 6].map((rank) =>
      weekdaysBetween(new Date(Date.UTC(2027, rank - 1, 1)), new Date(Date.UTC(2027, rank, 0))),
    )

    expect(counts).toEqual([21, 20, 23, 22, 21, 22])
    expect(sum(counts)).toBe(129)
  })
})

describe("projectedDays", () => {
  it("rounds an exact half up", () => {
    const april = forecastPhase({
      startDate: isoDayToDate("2027-04-01"),
      endDate: isoDayToDate("2027-04-30"),
      soldDays: 16.25,
    })

    const days = projectedDays(april, month("2027-04"))

    expect(days).toBe(16.5)
  })

  it.each([
    { phase: "made of a weekend", startDate: "2027-04-03", endDate: "2027-04-04", soldDays: 2 },
    { phase: "without sold days", startDate: "2027-04-01", endDate: "2027-04-30", soldDays: 0 },
  ])("projects nothing from a phase $phase", ({ startDate, endDate, soldDays }) => {
    const phase = forecastPhase({
      startDate: isoDayToDate(startDate),
      endDate: isoDayToDate(endDate),
      soldDays,
    })

    const days = projectedDays(phase, month("2027-04"))

    expect(days).toBe(0)
  })

  it.each([
    { edge: "ending", startDate: "2027-01-01", endDate: "2027-04-15", soldDays: 75, expected: 11 },
    {
      edge: "starting",
      startDate: "2027-04-15",
      endDate: "2027-06-30",
      soldDays: 55,
      expected: 12,
    },
  ])(
    "projects a partly covered month, the phase $edge on the 15th",
    ({ startDate, endDate, soldDays, expected }) => {
      const phase = forecastPhase({
        startDate: isoDayToDate(startDate),
        endDate: isoDayToDate(endDate),
        soldDays,
      })

      const days = projectedDays(phase, month("2027-04"))

      expect(days).toBe(expected)
    },
  )
})

describe("forecastYear", () => {
  it("reads the starting year", () => {
    const months = year2027()

    expect(months).toHaveLength(12)
    expect(months[0]).toMatchObject({
      state: "ENCAISSE",
      producedCents: 1_020_000,
      collectedCents: 0,
      invoices: [{ id: "january", number: "F202702-1" }],
      adjustable: false,
    })
    expect(months[1]).toMatchObject({
      state: "EN_ATTENTE",
      producedCents: 900_000,
      collectedCents: 1_020_000,
      paidInvoices: [{ id: "january", number: "F202702-1" }],
      deductionsCents: 275_400,
      netCents: 744_600,
      partial: false,
    })
    expect(months[3]).toMatchObject({ expectedCents: 1_980_000 })
    expect(months.slice(6).map(({ state, adjustable }) => ({ state, adjustable }))).toEqual(
      Array.from({ length: 6 }, () => ({ state: null, adjustable: true })),
    )
  })

  it("projects March to June from the phase", () => {
    const months = year2027().slice(2, 6)

    expect(months.map(({ days }) => days)).toEqual([18, 17, 16.5, 17])
    expect(months.map(({ projectedCents }) => projectedCents)).toEqual([
      1_080_000, 1_020_000, 990_000, 1_020_000,
    ])
    expect(months.map(({ state }) => state)).toEqual(Array(4).fill("PROJETE"))
  })

  it("keeps projecting a mission when another one is invoiced that month", () => {
    const invoice = forecastInvoice({ id: "march", mission: "other", month: month("2027-03") })

    const march = monthOf2027(3, { invoices: [invoice] })

    expect(march).toMatchObject({
      state: "EN_ATTENTE",
      days: 28,
      realCents: 600_000,
      projectedCents: 1_080_000,
      producedCents: 1_680_000,
      adjustable: false,
      suggestion: null,
    })
  })

  it("counts a report to invoice once, neither projected nor adjusted", () => {
    const reports = [adminReport("march")]

    const march = monthOf2027(3, { reports, adjustments: [adjustment("2027-03", 12)] })

    expect(march).toMatchObject({
      producedCents: 1_140_000,
      projectedCents: 0,
      adjustable: false,
      adjustment: null,
    })
  })

  it("never projects a past month or another year", () => {
    const input = forecastInput({
      invoices: [],
      phases: [
        forecastPhase({
          startDate: isoDayToDate("2026-01-01"),
          endDate: isoDayToDate("2028-12-31"),
          soldDays: 700,
        }),
      ],
      adjustments: [adjustment("2027-01", 10)],
    })

    const current = forecastYear(input, 2027, TODAY)
    const others = [2026, 2028].flatMap((year) => forecastYear(input, year, TODAY))

    expect(current.slice(0, 2).map(({ projectedCents }) => projectedCents)).toEqual([0, 0])
    expect(current[0]).toMatchObject({ adjustable: false, adjustment: null })
    expect(others).toHaveLength(24)
    expect(sum(others.map(({ days }) => days))).toBe(0)
  })

  it.each([
    {
      expected: "EN_ATTENTE",
      paidOn: null,
      reports: [{ ...adminReport("april", "other"), month: month("2027-04") }],
    },
    {
      expected: "A_FACTURER",
      paidOn: "2027-05-10",
      reports: [{ ...adminReport("april", "other"), month: month("2027-04") }],
    },
    { expected: "PROJETE", paidOn: "2027-05-10", reports: [] },
  ])("orders the states, $expected first", ({ expected, paidOn, reports }) => {
    const invoice = forecastInvoice({
      id: "april",
      mission: "third",
      month: month("2027-04"),
      paidOn: paidOn === null ? null : isoDayToDate(paidOn),
    })

    const april = monthOf2027(4, { invoices: [invoice], reports })

    expect(april?.state).toBe(expected)
  })

  it("leaves out the deductions of an invoice without a rate", () => {
    const paidOn = isoDayToDate("2027-03-05")
    const rated = forecastInvoice({ id: "rated", paidOn })
    const unrated = forecastInvoice({ id: "unrated", paidOn, rate: null })

    const march = monthOf2027(3, { invoices: [rated, unrated] })

    expect(march).toMatchObject({
      collectedCents: 1_200_000,
      deductionsCents: 162_000,
      netCents: 438_000,
      partial: true,
    })
  })

  it("turns an hourly invoice into days", () => {
    const invoice = forecastInvoice({ id: "hours", unit: "HEURE", quantity: 21 })

    const january = monthOf2027(1, { invoices: [invoice] })

    expect(january?.days).toBe(3)
  })

  it("lists each company of a month once, the contractor standing for a missing client", () => {
    const direct = forecastInvoice({ id: "direct", mission: "other", client: null })
    const again = forecastInvoice({ id: "again", mission: "third", client: null })

    const april = year2027({
      invoices: [direct, again].map((invoice) => ({ ...invoice, month: month("2027-04") })),
    })[3]

    expect(april?.clients).toEqual([direct.contractor, CLIENT])
  })
})

describe("forecastYear adjustment", () => {
  it("replaces the projected part", () => {
    const months = year2027({ adjustments: [adjustment("2027-04", 12)] })

    expect(months[3]).toMatchObject({
      state: "PROJETE",
      days: 12,
      projectedCents: 780_000,
      clients: [CLIENT],
      adjustment: { days: 12, dailyRate: 650, notes: null },
      suggestion: { days: 17, dailyRate: 600 },
    })
    expect(months[4]?.expectedCents).toBe(780_000)
  })

  it("applies to a month no phase covers", () => {
    const august = monthOf2027(8, { adjustments: [adjustment("2027-08", 5)] })

    expect(august).toMatchObject({
      state: "PROJETE",
      projectedCents: 325_000,
      clients: [],
      suggestion: null,
    })
  })

  it("cancels a projection with zero days", () => {
    const april = monthOf2027(4, { adjustments: [adjustment("2027-04", 0)] })

    expect(april).toMatchObject({ state: null, days: 0, projectedCents: 0, clients: [] })
  })

  it("is ignored once the month is invoiced", () => {
    const invoice = forecastInvoice({ id: "april", month: month("2027-04") })

    const april = monthOf2027(4, {
      invoices: [invoice],
      adjustments: [adjustment("2027-04", 12)],
    })

    expect(april).toMatchObject({
      producedCents: 600_000,
      adjustable: false,
      adjustment: null,
    })
  })

  it("suggests the days of the month and the rate of the phase carrying the most", () => {
    const inApril = {
      startDate: isoDayToDate("2027-04-01"),
      endDate: isoDayToDate("2027-04-30"),
    }
    const phases = [
      forecastPhase({ ...inApril, soldDays: 5 }),
      forecastPhase({ ...inApril, missionId: otherMission, soldDays: 15, dailyRate: 700 }),
    ]

    const april = monthOf2027(4, { phases })

    expect(april?.suggestion).toEqual({ days: 20, dailyRate: 700 })
  })
})

describe("forecastYear expected", () => {
  it.each([
    {
      what: "an overdue invoice",
      overrides: {
        invoices: [forecastInvoice({ id: "late", issuedOn: isoDayToDate("2027-01-04") })],
      },
      expectedCents: 600_000,
    },
    {
      what: "an unpaid invoice worked last year",
      overrides: {
        invoices: [
          forecastInvoice({
            id: "december",
            month: month("2026-12"),
            issuedOn: isoDayToDate("2027-01-04"),
          }),
        ],
      },
      expectedCents: 600_000,
    },
    {
      what: "an old report to invoice",
      overrides: {
        invoices: [],
        reports: [{ ...adminReport("november"), month: month("2026-11") }],
      },
      expectedCents: 1_140_000,
    },
  ])("expects $what this month", ({ overrides, expectedCents }) => {
    const march = monthOf2027(3, { phases: [], ...overrides })

    expect(march?.expectedCents).toBe(expectedCents)
  })

  it("expects a report to invoice the month after its work", () => {
    const reports = [adminReport("march")]

    const [march, april] = year2027({ invoices: [], phases: [], reports }).slice(2, 4)

    expect([march?.expectedCents, april?.expectedCents]).toEqual([0, 1_140_000])
  })

  it("drops what falls next year", () => {
    const december = forecastPhase({
      startDate: isoDayToDate("2027-12-01"),
      endDate: isoDayToDate("2027-12-31"),
      soldDays: 10,
    })

    const months = year2027({ invoices: [], phases: [december] })

    expect(months[11]?.projectedCents).toBe(600_000)
    expect(sum(months.map(({ expectedCents }) => expectedCents))).toBe(0)
  })

  it("keeps collected and expected apart on the current month", () => {
    const paid = forecastInvoice({ id: "paid", paidOn: isoDayToDate("2027-03-05") })
    const late = forecastInvoice({
      id: "late",
      quantity: 15,
      issuedOn: isoDayToDate("2027-01-04"),
    })

    const march = monthOf2027(3, { invoices: [paid, late] })

    expect(march).toMatchObject({ collectedCents: 600_000, expectedCents: 900_000 })
  })

  it("expects nothing on a past year", () => {
    const unpaid = forecastInvoice({ id: "unpaid", month: month("2026-05") })

    const months = forecastYear(forecastInput({ invoices: [unpaid] }), 2026, TODAY)

    expect(sum(months.map(({ expectedCents }) => expectedCents))).toBe(0)
  })
})

describe("forecastYears", () => {
  it.each([
    { offered: "the current year without any invoice", invoices: [], years: [2027] },
    {
      offered: "the year an invoice was worked and the year it was paid",
      invoices: [
        forecastInvoice({
          id: "december",
          month: month("2025-12"),
          paidOn: isoDayToDate("2026-01-20"),
        }),
      ],
      years: [2027, 2026, 2025],
    },
  ])("offers $offered", ({ invoices, years }) => {
    const offered = forecastYears(forecastInput({ invoices }), TODAY)

    expect(offered).toEqual(years)
  })

  it("opens on the new year on January 1st", () => {
    const newYear = isoDayToDate("2028-01-01")

    const [year] = forecastYears(forecastInput(), newYear)

    expect(year).toBe(2028)
    expect(forecastYear(forecastInput(), 2028, newYear)).toHaveLength(12)
  })
})

describe("forecastFooter", () => {
  it("totals the collected and the expected together", () => {
    const footer = forecastFooter(year2027())

    expect(footer).toEqual({
      days: 100.5,
      producedCents: 6_030_000,
      collectedCents: 6_030_000,
      deductionsCents: 275_400,
      netCents: 744_600,
      partial: false,
    })
  })
})

describe("forecastIndicators", () => {
  it("measures the collected and expected amounts of the year against the ceiling", () => {
    const indicators = forecastIndicators(year2027(), 8_360_000)

    expect(indicators).toEqual({
      collectedCents: 1_020_000,
      paidCount: 1,
      invoiceCount: 2,
      producedCents: 6_030_000,
      projectedCents: 4_110_000,
      netCents: 744_600,
      ratedCount: 1,
      partial: false,
      expectedTotalCents: 6_030_000,
      ceiling: { share: 6_030_000 / 8_360_000, tone: "success" },
    })
  })

  it("marks the year partial once a paid invoice has no rate", () => {
    const unrated = forecastInvoice({
      id: "unrated",
      paidOn: isoDayToDate("2027-03-05"),
      rate: null,
    })

    const { partial } = forecastIndicators(year2027({ invoices: [unrated] }), null)

    expect(partial).toBe(true)
  })
})

describe("cumulative", () => {
  it("adds up the produced amounts, and the collected with the expected", () => {
    const points = cumulative(year2027())

    expect(points[3]).toEqual({
      month: month("2027-04"),
      producedCents: 4_020_000,
      collectedCents: 3_000_000,
    })
    expect(points[11]).toMatchObject({ producedCents: 6_030_000, collectedCents: 6_030_000 })
  })
})
