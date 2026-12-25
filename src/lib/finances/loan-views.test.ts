import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { adminLoan, balance, loanPhaseLine } from "@/testing/finances"

import {
  balanceChartPoints,
  loanFooter,
  loanIndicators,
  loanRows,
  repaidInYearCents,
} from "./loan-views"

const TODAY = isoDayToDate("2027-03-15")

// Relevé d'avant le 31 décembre puis de l'année : 750,00 € remboursés en 2027.
const car = adminLoan({
  balances: [balance("2026-12-10", 375000), balance("2027-03-10", 300000)],
})

const lent = adminLoan({
  id: "lent",
  name: "Prêt à Jane Doe",
  direction: "PRETE",
  balances: [balance("2026-12-10", 200000), balance("2027-03-10", 150000)],
})

const repaid = adminLoan({
  id: "repaid",
  name: "Prêt cuisine",
  balances: [balance("2026-12-10", 100000), balance("2027-03-10", 0)],
})

const withoutPayment = adminLoan({
  id: "family",
  name: "Prêt de Jane Doe",
  phases: [loanPhaseLine({ paymentCents: 0, insuranceCents: 0 })],
  balances: [balance("2027-03-10", 500000)],
})

describe("repaidInYearCents", () => {
  it.each([
    { title: "compares the last statement with the end of last year", loan: car, cents: 75000 },
    {
      title: "starts from the capital for a loan born in the year",
      loan: adminLoan({
        startedOn: isoDayToDate("2027-01-15"),
        balances: [balance("2027-03-10", 800000)],
      }),
      cents: 100000,
    },
    { title: "counts a loan repaid in the year", loan: repaid, cents: 100000 },
    {
      title: "counts nothing for an older loan with a single statement this year",
      loan: adminLoan(),
      cents: 0,
    },
    {
      title: "starts from the first statement of the year without an earlier one",
      loan: adminLoan({
        balances: [balance("2027-03-10", 300000), balance("2027-01-10", 350000)],
      }),
      cents: 50000,
    },
    {
      title: "never goes negative when a statement went up",
      loan: adminLoan({
        balances: [balance("2026-12-10", 300000), balance("2027-03-10", 350000)],
      }),
      cents: 0,
    },
    { title: "ignores a lent loan", loan: lent, cents: 0 },
    {
      title: "counts only this year's charges with one statement a year",
      loan: adminLoan({
        balances: [balance("2026-03-10", 600000), balance("2027-03-10", 300000)],
      }),
      cents: 75000,
    },
    {
      title: "counts nothing when the payment does not cover the interest",
      loan: adminLoan({
        phases: [loanPhaseLine({ rateBp: 600, paymentCents: 1000 })],
        balances: [balance("2026-06-10", 500000)],
      }),
      cents: 0,
    },
  ])("$title", ({ loan, cents }) => {
    const repaidCents = repaidInYearCents([loan], 2027)

    expect(repaidCents).toBe(cents)
  })
})

describe("loanIndicators", () => {
  it("leaves lent and repaid loans out of what is owed", () => {
    const indicators = loanIndicators([car, lent, repaid], TODAY)

    expect(indicators).toEqual({
      owedCents: 300000,
      owedCount: 1,
      monthlyCents: 25400,
      nextRepaid: { on: isoDayToDate("2028-03-10"), name: "Prêt auto" },
      repaidInYearCents: 175000,
    })
  })

  it("has none without a loan to repay", () => {
    const indicators = loanIndicators([lent, repaid], TODAY)

    expect(indicators).toBeNull()
  })

  it("picks the next end among those still to come", () => {
    const overdue = adminLoan({ id: "overdue", balances: [balance("2026-12-10", 25000)] })
    const endingToday = adminLoan({
      id: "works",
      name: "Prêt travaux",
      chargeDay: 15,
      balances: [balance("2027-02-20", 25000)],
    })

    const indicators = loanIndicators([overdue, withoutPayment, car, endingToday], TODAY)

    expect(indicators?.nextRepaid).toEqual({ on: TODAY, name: "Prêt travaux" })
  })
})

describe("loanRows", () => {
  it("lists the loans by decreasing balance, repaid ones last", () => {
    const rows = loanRows([repaid, lent, withoutPayment, car])

    expect(rows).toEqual([withoutPayment, car, lent, repaid])
  })
})

describe("loanFooter", () => {
  it("totals the owed loans only", () => {
    const footer = loanFooter([car, lent, repaid], TODAY)

    expect(footer).toEqual({ owedCents: 300000, monthlyCents: 25400 })
  })
})

describe("balanceChartPoints", () => {
  it("steps up to a far last year and keeps it", () => {
    const mortgage = adminLoan({
      capitalCents: 3000000,
      phases: [loanPhaseLine({ paymentCents: 10000 })],
      balances: [balance("2027-03-10", 2760000)],
    })

    const years = balanceChartPoints([mortgage], TODAY).map(({ year }) => year)

    expect(years).toEqual([2027, 2031, 2035, 2039, 2043, 2047, 2050])
  })

  it("shows two years when the end falls this year", () => {
    const almostRepaid = adminLoan({ balances: [balance("2027-03-10", 50000)] })

    const years = balanceChartPoints([almostRepaid], TODAY).map(({ year }) => year)

    expect(years).toEqual([2027, 2028])
  })

  it("has none without a loan to repay", () => {
    const points = balanceChartPoints([lent, repaid], TODAY)

    expect(points).toEqual([])
  })

  const uncovered = adminLoan({
    id: "uncovered",
    phases: [loanPhaseLine({ rateBp: 600, paymentCents: 1000 })],
    balances: [balance("2027-03-10", 500000)],
  })

  it.each([
    { title: "holds a loan that pays nothing at its last balance", endless: withoutPayment },
    { title: "holds a loan whose payment does not cover the interest", endless: uncovered },
  ])("$title", ({ endless }) => {
    const points = balanceChartPoints([car, endless, lent], TODAY)

    expect(points).toEqual([
      { year: 2027, balanceCents: 575000 },
      { year: 2028, balanceCents: 500000 },
    ])
  })
})
