import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { balance, loanLine, loanPhaseLine, suspendedThenResumed } from "@/testing/finances"

import { balanceAt, loanEnd, projectLoan } from "./loan-projection"

const computed = (isoDay: string) => ({ kind: "computed", on: isoDayToDate(isoDay) })

describe("projectLoan", () => {
  it("adds monthly interest before the payment", () => {
    const loan = loanLine({
      chargeDay: 5,
      phases: [loanPhaseLine({ rateBp: 600, paymentCents: 50000 })],
      balances: [balance("2027-03-05", 1000000)],
    })

    const points = projectLoan(loan)

    expect(points.slice(0, 3)).toEqual([
      balance("2027-03-05", 1000000),
      balance("2027-04-05", 955000),
      balance("2027-05-05", 909775),
    ])
  })

  it("changes payment at a tier", () => {
    const loan = loanLine({
      phases: [
        loanPhaseLine({ endsOn: isoDayToDate("2027-04-30") }),
        loanPhaseLine({ startsOn: isoDayToDate("2027-05-01"), paymentCents: 50000 }),
      ],
    })

    const points = projectLoan(loan)

    expect(points.slice(1, 4)).toEqual([
      balance("2027-04-10", 275000),
      balance("2027-05-10", 225000),
      balance("2027-06-10", 175000),
    ])
  })

  it("leaves the balance still during a deferral", () => {
    const loan = loanLine({
      phases: [
        loanPhaseLine({
          nature: "DIFFERE",
          endsOn: isoDayToDate("2027-05-31"),
          rateBp: 600,
          paymentCents: 1500,
        }),
        loanPhaseLine({ startsOn: isoDayToDate("2027-06-01") }),
      ],
    })

    const points = projectLoan(loan)

    expect(points.slice(1, 4)).toEqual([
      balance("2027-04-10", 300000),
      balance("2027-05-10", 300000),
      balance("2027-06-10", 275000),
    ])
  })
})

describe("loanEnd", () => {
  it.each([
    {
      title: "repays the starting loan in March 2028",
      loan: loanLine(),
      expected: computed("2028-03-10"),
    },
    {
      title: "counts this month's charge when the statement comes before it",
      loan: loanLine({ balances: [balance("2027-03-08", 300000)] }),
      expected: computed("2028-02-10"),
    },
    {
      title: "pushes the end back by a six-month suspension",
      loan: loanLine({ phases: suspendedThenResumed }),
      expected: computed("2028-09-10"),
    },
    {
      title: "ends in February 2028 from a lower statement",
      loan: loanLine({
        balances: [balance("2027-03-10", 300000), balance("2027-03-12", 270000)],
      }),
      expected: computed("2028-02-10"),
    },
    {
      title: "keeps applying the last dated phase",
      loan: loanLine({ phases: [loanPhaseLine({ endsOn: isoDayToDate("2027-05-31") })] }),
      expected: computed("2028-03-10"),
    },
    {
      title: "clears a remainder under one euro",
      loan: loanLine({ balances: [balance("2027-03-10", 25099)] }),
      expected: computed("2027-04-10"),
    },
    {
      title: "has no end when the payment does not cover the interest",
      loan: loanLine({ phases: [loanPhaseLine({ rateBp: 600, paymentCents: 1000 })] }),
      expected: { kind: "unknown" },
    },
    {
      title: "dates a repaid loan from its zero statement",
      loan: loanLine({ balances: [balance("2027-03-12", 0)] }),
      expected: { kind: "repaid", on: isoDayToDate("2027-03-12") },
    },
  ])("$title", ({ loan, expected }) => {
    const result = loanEnd(loan)

    expect(result).toEqual(expected)
  })
})

describe("balanceAt", () => {
  const loan = loanLine({
    balances: [balance("2026-12-10", 375000), balance("2027-03-10", 300000)],
  })

  it.each([
    { title: "follows the projection after the last statement", day: "2027-05-09", cents: 275000 },
    { title: "keeps the earlier of two statements", day: "2027-03-09", cents: 375000 },
    { title: "owes the capital before the first statement", day: "2026-01-01", cents: 900000 },
    { title: "owes nothing before the loan starts", day: "2025-03-09", cents: 0 },
  ])("$title", ({ day, cents }) => {
    const owed = balanceAt(loan, isoDayToDate(day))

    expect(owed).toBe(cents)
  })
})
