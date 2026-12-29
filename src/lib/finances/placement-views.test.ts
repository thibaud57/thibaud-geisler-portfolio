import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { adminPlacement, statement, TODAY } from "@/testing/finances"

import {
  allocation,
  allocationSlices,
  placementFooter,
  placementGroup,
  placementGroupMeta,
  placementIndicators,
  yearGainLines,
  placementRows,
  statementFooter,
  statementRows,
  targetShareSum,
  yearEndValues,
  yearGroupMeta,
} from "./placement-views"

// Le placement de départ : sans relevé en 2027.
const etf = adminPlacement()

const gold = adminPlacement({
  id: "gold",
  name: "Or",
  category: "OR",
  targetShare: 20,
  monthlyPaymentCents: 10000,
  statements: [statement("2027-02-01", 200000)],
})

const read = adminPlacement({
  statements: [
    statement("2027-03-10", 1980000, 60000),
    statement("2027-01-31", 1900000, 30000),
    statement("2026-12-31", 1850000, 360000),
    statement("2025-12-31", 1420000),
  ],
})

const booklet = adminPlacement({
  id: "booklet",
  name: "Livret A",
  category: "EPARGNE",
  targetShare: null,
  statements: [statement("2027-03-10", 1030000, 0), statement("2026-12-31", 1000000)],
})

const emptied = adminPlacement({
  id: "emptied",
  name: "Livret vidé",
  category: "EPARGNE",
  targetShare: null,
  monthlyPaymentCents: 0,
  statements: [statement("2027-03-10", 0, 0), statement("2026-12-31", 0)],
})

const closed = adminPlacement({
  id: "closed",
  name: "Ancien PEA",
  status: "CLOTURE",
  statements: [statement("2027-01-10", 0, -500000), statement("2025-12-31", 500000)],
})

const unread = adminPlacement({ id: "unread", name: "Bitcoin", statements: [] })

const invested = (id: string, valueCents: number, targetShare: number) =>
  adminPlacement({
    id,
    name: id,
    targetShare,
    statements: [statement("2027-03-10", valueCents)],
  })

const paused = adminPlacement({
  id: "paused",
  name: "PEA en pause",
  status: "EN_PAUSE",
  monthlyPaymentCents: 10000,
  statements: [statement("2027-03-10", 410000, 0), statement("2026-12-31", 400000)],
})

const soldThisYear = adminPlacement({
  id: "sold-this-year",
  name: "PEA soldé",
  status: "CLOTURE",
  statements: [statement("2027-01-10", 520000, 10000), statement("2025-12-31", 500000)],
})

// Des retraits plus lourds que le capital de départ : un gain sans base à laquelle le rapporter.
const drained = adminPlacement({
  id: "drained",
  name: "Compte vidé",
  statements: [statement("2027-03-10", 5000, -100000), statement("2026-12-31", 100000)],
})

// Chaque relevé a sa base, mais les retraits de l'année dépassent la valeur de début.
const cashedOut = adminPlacement({
  id: "cashed-out",
  name: "Jetons",
  statements: [
    statement("2027-03-10", 100000, -400000),
    statement("2027-01-31", 500000, -90000),
    statement("2026-12-31", 100000),
  ],
})

// 1 500 € placés, 1 800 € retirés, plus rien : 300 € gagnés sur une base négative.
const soldOut = adminPlacement({
  id: "sold-out",
  name: "PEA retiré",
  statements: [statement("2027-03-10", 0, -180000), statement("2026-12-31", 150000)],
})

const TARGETED = [
  invested("world", 1400000, 65),
  invested("gold", 200000, 20),
  invested("crypto", 400000, 15),
]

describe("placementIndicators", () => {
  it("totals non-closed placements and names those whose gain is unknown", () => {
    const indicators = placementIndicators([etf, gold, closed, unread], TODAY)

    expect(indicators).toMatchObject({
      valueCents: 2050000,
      investedCents: 2050000,
      gain: { rate: null, cents: null, unknown: ["Or"] },
    })
  })

  it("relates the known gains of the year to what was invested", () => {
    const indicators = placementIndicators([read, booklet, gold], TODAY)

    expect(indicators).toMatchObject({
      valueCents: 3210000,
      investedCents: 2180000,
      gain: {
        rate: expect.closeTo(70000 / 2940000, 6) as unknown,
        cents: 70000,
        unknown: ["Or"],
      },
    })
  })

  it.each([
    {
      title: "has no rate when nothing was invested",
      placements: [emptied],
      expected: { rate: null, cents: 0, unknown: [] },
    },
    {
      title: "has no gain amount without a statement in the year",
      placements: [etf],
      expected: { rate: null, cents: null, unknown: [] },
    },
    {
      title: "keeps a gain without capital out of the rate but not out of the amount",
      placements: [read, drained],
      expected: {
        rate: expect.closeTo(40000 / 1940000, 6) as unknown,
        cents: 45000,
        unknown: [],
      },
    },
  ])("$title", ({ placements, expected }) => {
    const indicators = placementIndicators(placements, TODAY)

    expect(indicators.gain).toEqual(expected)
  })

  it("counts monthly payments of running placements only", () => {
    const indicators = placementIndicators([etf, gold, paused, closed, emptied], TODAY)

    expect(indicators).toMatchObject({ monthlyPaymentCents: 40000, fedCount: 2 })
  })

  it("keeps the first of the allocation on an equal gap", () => {
    const placements = [invested("short", 900000, 50), invested("over", 1100000, 50)]

    const indicators = placementIndicators(placements, TODAY)

    expect(indicators.widestGap).toEqual({ name: "over", points: 5 })
  })
})

describe("yearGainLines", () => {
  it.each([
    [
      "puts the rate first, the amount under it",
      { rate: 0.0366, cents: 70000, unknown: [] },
      { primary: "+3,7\u00a0%", secondary: "+700\u00a0€, versements déduits" },
    ],
    [
      "puts the amount first when there is no rate",
      { rate: null, cents: 30000, unknown: ["Or"] },
      { primary: "+300\u00a0€", secondary: "versements déduits, sans Or" },
    ],
    [
      "only names the unknown gains when none is known",
      { rate: null, cents: null, unknown: ["Or", "Bitcoin"] },
      { primary: null, secondary: "sans Or, Bitcoin" },
    ],
    ["is empty without any gain", { rate: null, cents: null, unknown: [] }, null],
  ])("%s", (_case, gain, expected) => {
    const lines = yearGainLines(gain)

    expect(lines).toEqual(expected)
  })
})

describe("targetShareSum", () => {
  it.each([
    ["adds up to 100", TARGETED, 100],
    ["exceeds 100", [...TARGETED, invested("extra", 100000, 10)], 110],
    ["falls short of 100", [invested("world", 1400000, 65), invested("gold", 200000, 30)], 95],
    ["leaves a closed placement out", [...TARGETED, closed], 100],
    ["counts a placement without any statement", [gold, unread], 85],
    ["is absent without an invested placement", [booklet, closed], null],
  ])("%s", (_case, placements, expected) => {
    const sum = targetShareSum(placements)

    expect(sum).toBe(expected)
  })
})

describe("allocation", () => {
  it("splits invested placements against their target", () => {
    const placements = [...TARGETED, booklet]

    const rows = allocation(placements)
    const { investedCents, widestGap } = placementIndicators(placements, TODAY)

    expect(rows.map(({ name, share, target, gap }) => [name, share, target, gap])).toEqual([
      ["world", 70, 65, 5],
      ["crypto", 20, 15, 5],
      ["gold", 10, 20, -10],
    ])
    expect(investedCents).toBe(2000000)
    expect(widestGap).toEqual({ name: "gold", points: -10 })
  })

  it("leaves closed and statement-less placements out of the allocation", () => {
    const rows = allocation([etf, closed, unread])

    expect(rows.map(({ name, share }) => [name, share])).toEqual([["ETF Monde", 100]])
  })

  it("has no row when nothing is invested", () => {
    const placements = [invested("world", 0, 65)]

    const rows = allocation(placements)
    const { widestGap } = placementIndicators(placements, TODAY)

    expect(rows).toEqual([])
    expect(widestGap).toBeNull()
  })
})

describe("allocationSlices", () => {
  const rowsOf = (count: number) =>
    allocation(
      Array.from({ length: count }, (_, index) =>
        invested(`p${index + 1}`, (count - index) * 1000, 10),
      ),
    )

  it("gives five placements a slice each", () => {
    const slices = allocationSlices(rowsOf(5))

    expect(slices.map(({ label, valueCents }) => [label, valueCents])).toEqual([
      ["p1", 5000],
      ["p2", 4000],
      ["p3", 3000],
      ["p4", 2000],
      ["p5", 1000],
    ])
  })

  it("groups the tail past five placements", () => {
    const slices = allocationSlices(rowsOf(6))

    expect(slices).toHaveLength(5)
    expect(slices.at(-1)).toEqual({ label: "Autres", valueCents: 3000 })
  })
})

describe("placementFooter", () => {
  it("totals the known values of the rows", () => {
    const footer = placementFooter([read, booklet, gold, unread], 2027)

    expect(footer).toEqual({
      monthlyPaymentCents: 100000,
      valueCents: 3210000,
      paidInCents: 90000,
      gainCents: 70000,
    })
  })

  it("leaves closed values and stopped payments out, like the indicators", () => {
    const rows = [read, paused, soldThisYear]

    const footer = placementFooter(rows, 2027)
    const { valueCents, monthlyPaymentCents, gain } = placementIndicators(rows, TODAY)

    expect(footer).toEqual({
      monthlyPaymentCents: 30000,
      valueCents: 2390000,
      paidInCents: 90000,
      gainCents: 50000,
    })
    expect(footer).toMatchObject({ valueCents, monthlyPaymentCents, gainCents: gain.cents })
  })

  it("leaves paid-in and gain empty when no row carries any", () => {
    const footer = placementFooter([etf, unread], 2027)

    expect(footer).toMatchObject({ paidInCents: null, gainCents: null })
  })
})

describe("placementGroup", () => {
  it("separates invested placements from savings", () => {
    const groups = [etf, booklet].map(placementGroup)

    expect(groups).toEqual(["invested", "savings"])
  })
})

describe("placementRows", () => {
  it("lists by decreasing value, then the unread, closed placements last", () => {
    const rows = placementRows([closed, unread, gold, soldThisYear, emptied, etf])

    expect(rows).toEqual([etf, gold, emptied, unread, soldThisYear, closed])
  })

  it("orders equal values by name", () => {
    const zeta = invested("Zeta", 100000, 10)
    const eta = invested("Êta", 100000, 10)

    const rows = placementRows([zeta, eta])

    expect(rows).toEqual([eta, zeta])
  })
})

describe("placementGroupMeta", () => {
  it.each([
    ["1 placement · 18\u202f500\u00a0€", [etf]],
    ["2 placements · 20\u202f500\u00a0€", [etf, gold]],
  ])("writes the group meta in singular and plural: %s", (expected, placements) => {
    const meta = placementGroupMeta(placements)

    expect(meta).toBe(expected)
  })

  it("counts a closed placement without its value", () => {
    const meta = placementGroupMeta([etf, soldThisYear])

    expect(meta).toBe("2 placements · 18\u202f500\u00a0€")
  })
})

describe("statementRows", () => {
  it("gives each statement the value of the previous one", () => {
    const rows = statementRows([etf, gold])

    expect(
      rows.map(({ placement, year, previousValueCents, gain }) => [
        placement.name,
        year,
        previousValueCents,
        gain.kind,
      ]),
    ).toEqual([
      ["Or", 2027, null, "unknown"],
      ["ETF Monde", 2026, 1420000, "known"],
      ["ETF Monde", 2025, null, "unknown"],
    ])
  })
})

describe("statementRows order", () => {
  it("lists the most recent statements first, then by placement name", () => {
    const rows = statementRows([gold, booklet, etf])

    expect(rows.map(({ placement, statement }) => [placement.name, statement.on])).toEqual([
      ["Livret A", isoDayToDate("2027-03-10")],
      ["Or", isoDayToDate("2027-02-01")],
      ["ETF Monde", isoDayToDate("2026-12-31")],
      ["Livret A", isoDayToDate("2026-12-31")],
      ["ETF Monde", isoDayToDate("2025-12-31")],
    ])
  })
})

describe("statementRows paid-in amounts", () => {
  it("drops the amount left on a statement that became the first", () => {
    const leftover = adminPlacement({
      statements: [statement("2027-03-10", 210000, 0), statement("2027-02-01", 200000, 5000)],
    })

    const rows = statementRows([leftover])

    expect(rows.map(({ paidInCents }) => paidInCents)).toEqual([0, null])
  })
})

const rowsOfYear = (year: number) => statementRows([read, gold]).filter((row) => row.year === year)

describe("yearGroupMeta", () => {
  it("values a year group with one statement per placement", () => {
    const rows = rowsOfYear(2027).toReversed()

    const meta = yearGroupMeta(rows)

    expect(meta).toBe("3 relevés · 21\u202f800\u00a0€ · gain +2,1\u00a0% (+400\u00a0€)")
  })

  it("leaves the gain out when none is known", () => {
    const rows = statementRows([gold])

    const meta = yearGroupMeta(rows)

    expect(meta).toBe("1 relevé · 2\u202f000\u00a0€")
  })

  it.each([
    ["alone", [cashedOut], "2 relevés · 1\u202f000\u00a0€ · gain +4\u202f900\u00a0€"],
    [
      "beside a rated one",
      [cashedOut, read],
      "4 relevés · 20\u202f800\u00a0€ · gain +2,1\u00a0% (+5\u202f300\u00a0€)",
    ],
  ])("keeps a placement without capital out of the rate, %s", (_case, placements, expected) => {
    const rows = statementRows(placements).filter((row) => row.year === 2027)

    const meta = yearGroupMeta(rows)

    expect(meta).toBe(expected)
  })
})

describe("a gain on a base that is not positive", () => {
  it("counts in the group amount and the footers, out of the rate", () => {
    const rows = statementRows([soldOut]).filter((row) => row.year === 2027)

    const meta = yearGroupMeta(rows)
    const statements = statementFooter(rows)
    const placements = placementFooter([soldOut], 2027)

    expect(meta).toBe("1 relevé · 0\u00a0€ · gain +300\u00a0€")
    expect(statements).toEqual({ paidInCents: -180000, gainCents: 30000 })
    expect(placements.gainCents).toBe(30000)
  })
})

describe("statementFooter", () => {
  it("totals paid-in and gain in the yearly footer", () => {
    const leftover = adminPlacement({
      id: "leftover",
      statements: [statement("2027-02-01", 200000, 5000)],
    })
    const rows = [...rowsOfYear(2027), ...statementRows([leftover])]

    const footer = statementFooter(rows)

    expect(footer).toEqual({ paidInCents: 90000, gainCents: 40000 })
  })

  it("is empty when no row carries an amount", () => {
    const rows = statementRows([gold])

    const footer = statementFooter(rows)

    expect(footer).toEqual({ paidInCents: null, gainCents: null })
  })
})

describe("yearEndValues", () => {
  it("carries the last statement forward at year end", () => {
    const old = adminPlacement({
      statements: [statement("2027-01-10", 900000, 0), statement("2024-12-31", 600000)],
    })

    const values = yearEndValues([old, booklet], TODAY)

    expect(values).toEqual([
      { year: 2024, investedCents: 600000, savingsCents: 0 },
      { year: 2025, investedCents: 600000, savingsCents: 0 },
      { year: 2026, investedCents: 600000, savingsCents: 1000000 },
      { year: 2027, investedCents: 900000, savingsCents: 1030000 },
    ])
  })

  it("stops a closed placement after its last year", () => {
    const sold = adminPlacement({
      id: "sold",
      status: "CLOTURE",
      statements: [statement("2025-06-30", 500000)],
    })

    const values = yearEndValues([sold], TODAY)

    expect(values.map(({ investedCents }) => investedCents)).toEqual([500000, 0, 0])
  })

  it("keeps the last seven years", () => {
    const old = adminPlacement({ statements: [statement("2015-12-31", 100000)] })

    const values = yearEndValues([old], TODAY)

    expect(values.map(({ year }) => year)).toEqual([2021, 2022, 2023, 2024, 2025, 2026, 2027])
  })

  it("has none without a statement", () => {
    const values = yearEndValues([unread], TODAY)

    expect(values).toEqual([])
  })
})
