import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"

import {
  isActiveExpense,
  monthlyCostCents,
  nextChargeOn,
  type ExpenseLine,
  vitalMinimumCents,
  withCurrentExpense,
  yearlyCostCents,
} from "./expenses"

const TODAY = isoDayToDate("2027-03-15")

function expenseLine(overrides: Partial<ExpenseLine> = {}): ExpenseLine {
  return {
    frequency: "MENSUEL",
    amountCents: 3_000,
    firstChargeOn: null,
    endsOn: null,
    ...overrides,
  }
}

describe("expense costs", () => {
  it.each([
    { frequency: "HEBDOMADAIRE", amountCents: 9_500, yearly: 494_000, monthly: 41_167 },
    { frequency: "MENSUEL", amountCents: 3_000, yearly: 36_000, monthly: 3_000 },
    { frequency: "TRIMESTRIEL", amountCents: 24_000, yearly: 96_000, monthly: 8_000 },
    { frequency: "SEMESTRIEL", amountCents: 9_000, yearly: 18_000, monthly: 1_500 },
    { frequency: "ANNUEL", amountCents: 1_440, yearly: 1_440, monthly: 120 },
  ] as const)(
    "computes the yearly and monthly cost of a $frequency charge",
    ({ frequency, amountCents, yearly, monthly }) => {
      const line = expenseLine({ frequency, amountCents })

      const costs = {
        yearly: yearlyCostCents(line, TODAY),
        monthly: monthlyCostCents(line, TODAY),
      }

      expect(costs).toEqual({ yearly, monthly })
    },
  )

  it.each([
    {
      behaviour: "stays active on its last day",
      readOn: "2027-03-15",
      active: true,
      yearly: 36_000,
      monthly: 3_000,
    },
    {
      behaviour: "is ended the day after its last one",
      readOn: "2027-03-16",
      active: false,
      yearly: null,
      monthly: null,
    },
  ])("$behaviour", ({ readOn, active, yearly, monthly }) => {
    const line = expenseLine({ endsOn: TODAY })
    const today = isoDayToDate(readOn)

    const state = {
      active: isActiveExpense(line, today),
      yearly: yearlyCostCents(line, today),
      monthly: monthlyCostCents(line, today),
    }

    expect(state).toEqual({ active, yearly, monthly })
  })

  it("sums the vital minimum before rounding", () => {
    const weekly = expenseLine({ frequency: "HEBDOMADAIRE", amountCents: 9_500 })
    const ended = expenseLine({ endsOn: isoDayToDate("2027-03-14") })

    const minimum = vitalMinimumCents([weekly, weekly, ended], TODAY)

    expect(minimum).toBe(82_333)
  })
})

describe("nextChargeOn", () => {
  it.each([
    { readOn: "2027-03-15", expected: "2027-04-30" },
    { readOn: "2027-05-01", expected: "2027-07-31" },
  ])("keeps the day of a month-end charge, read on $readOn", ({ readOn, expected }) => {
    const line = expenseLine({
      frequency: "TRIMESTRIEL",
      firstChargeOn: isoDayToDate("2026-01-31"),
    })

    const next = nextChargeOn(line, isoDayToDate(readOn))

    expect(next).toEqual(isoDayToDate(expected))
  })

  it("returns today when a charge falls today", () => {
    const line = expenseLine({ firstChargeOn: isoDayToDate("2026-10-15") })

    const next = nextChargeOn(line, TODAY)

    expect(next).toEqual(TODAY)
  })

  it("steps a weekly charge by seven days", () => {
    const line = expenseLine({
      frequency: "HEBDOMADAIRE",
      firstChargeOn: isoDayToDate("2027-01-02"),
    })

    const next = nextChargeOn(line, TODAY)

    expect(next).toEqual(isoDayToDate("2027-03-20"))
  })

  it("returns the first charge when it is still to come", () => {
    const line = expenseLine({ firstChargeOn: isoDayToDate("2027-06-01") })

    const next = nextChargeOn(line, TODAY)

    expect(next).toEqual(isoDayToDate("2027-06-01"))
  })

  it("returns a charge that falls on the last day", () => {
    const line = expenseLine({
      firstChargeOn: isoDayToDate("2026-10-20"),
      endsOn: isoDayToDate("2027-03-20"),
    })

    const next = nextChargeOn(line, TODAY)

    expect(next).toEqual(isoDayToDate("2027-03-20"))
  })

  it.each([
    { reason: "without a first charge", line: expenseLine() },
    {
      reason: "once ended",
      line: expenseLine({
        firstChargeOn: isoDayToDate("2026-10-15"),
        endsOn: isoDayToDate("2027-03-14"),
      }),
    },
    {
      reason: "when the next one falls past its end",
      line: expenseLine({
        frequency: "ANNUEL",
        firstChargeOn: isoDayToDate("2026-10-01"),
        endsOn: isoDayToDate("2027-06-30"),
      }),
    },
  ])("has no next charge $reason", ({ line }) => {
    const next = nextChargeOn(line, TODAY)

    expect(next).toBeNull()
  })
})

describe("withCurrentExpense", () => {
  const hosting = { id: "hosting", name: "Hébergement web" }
  const ended = { id: "ended", name: "Énergie" }

  it.each([
    {
      current: ended,
      names: ["Énergie", "Hébergement web"],
      context: "an ended line in its place",
    },
    { current: hosting, names: ["Hébergement web"], context: "a listed line once" },
    { current: null, names: ["Hébergement web"], context: "the offered lines without a choice" },
  ])("lists $context", ({ current, names }) => {
    const options = withCurrentExpense([hosting], current)

    expect(options.map(({ name }) => name)).toEqual(names)
  })
})
