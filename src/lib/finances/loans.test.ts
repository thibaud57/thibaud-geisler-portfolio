import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import {
  adminLoan,
  balance,
  loanLine,
  loanPhaseLine,
  suspendedThenResumed,
} from "@/testing/finances"

import {
  balanceDayFor,
  currentPaymentCents,
  latestBalance,
  loanLenders,
  loanStatus,
  loanTableSubtitle,
  nextLoanChargeOn,
  owedMonthlyCents,
  phaseOn,
  repaidShare,
  shownRateBp,
} from "./loans"

const TODAY = isoDayToDate("2027-03-15")

const repaid = [balance("2027-03-10", 0)]

const dated = loanPhaseLine({ endsOn: isoDayToDate("2026-12-31") })

const later = loanPhaseLine({ startsOn: isoDayToDate("2027-06-01"), paymentCents: 30000 })

const [, suspension] = suspendedThenResumed

describe("phaseOn", () => {
  it("returns the covering phase", () => {
    const phase = phaseOn(suspendedThenResumed, isoDayToDate("2027-04-01"))

    expect(phase).toBe(suspension)
  })

  it("extends a dated phase nothing follows", () => {
    const phase = phaseOn([dated], TODAY)

    expect(phase).toBe(dated)
  })

  it("keeps the earlier phase inside a gap", () => {
    const phase = phaseOn([later, dated], TODAY)

    expect(phase).toBe(dated)
  })

  it("has no phase before the first one", () => {
    const phase = phaseOn([later], TODAY)

    expect(phase).toBeNull()
  })
})

describe("shownRateBp", () => {
  const paid = loanPhaseLine({ rateBp: 390, endsOn: isoDayToDate("2027-02-28") })
  const paused = loanPhaseLine({
    nature: "SUSPENSION",
    startsOn: isoDayToDate("2027-03-01"),
    rateBp: 0,
    paymentCents: 0,
  })
  const resumed = loanPhaseLine({ startsOn: isoDayToDate("2027-10-01"), rateBp: 250 })

  it.each([
    ["the phase of the day", [paid], 390],
    ["the phase before a suspension", [paid, paused, resumed], 390],
    ["the next phase when a suspension opens the loan", [resumed, paused], 250],
    ["no interest when there are only suspensions", [paused], 0],
    ["nothing before the first phase", [resumed], null],
  ])("reads %s", (_case, phases, expected) => {
    const rateBp = shownRateBp(phases, TODAY)

    expect(rateBp).toBe(expected)
  })
})

describe("latestBalance", () => {
  it("reads the most recent statement whatever the order", () => {
    const latest = balance("2027-03-10", 300000)
    const older = balance("2026-12-10", 375000)

    const read = latestBalance(loanLine({ balances: [latest, older] }))

    expect(read).toBe(latest)
  })
})

describe("loanStatus", () => {
  it("orders the status", () => {
    const suspended = [loanPhaseLine({ nature: "SUSPENSION", paymentCents: 0 })]
    const loans = [
      loanLine({ phases: suspended, balances: repaid }),
      loanLine({ phases: suspended }),
      loanLine({ phases: [loanPhaseLine({ nature: "DIFFERE" })] }),
      loanLine(),
    ]

    const statuses = loans.map((loan) => loanStatus(loan, TODAY))

    expect(statuses).toEqual(["SOLDE", "SUSPENDU", "DIFFERE", "EN_COURS"])
  })
})

describe("currentPaymentCents", () => {
  it("adds the insurance to the payment", () => {
    const payment = currentPaymentCents(loanLine(), TODAY)

    expect(payment).toBe(25400)
  })

  it("pays nothing once repaid", () => {
    const payment = currentPaymentCents(loanLine({ balances: repaid }), TODAY)

    expect(payment).toBe(0)
  })

  it("pays nothing before the first phase", () => {
    const payment = currentPaymentCents(loanLine({ phases: [later] }), TODAY)

    expect(payment).toBe(0)
  })
})

describe("owedMonthlyCents", () => {
  it("adds up the current payments of the owed loans only", () => {
    const loans = [
      loanLine(),
      loanLine({ phases: [loanPhaseLine({ paymentCents: 10000 })] }),
      loanLine({ direction: "PRETE" }),
      loanLine({ balances: repaid }),
    ]

    const monthly = owedMonthlyCents(loans, TODAY)

    expect(monthly).toBe(35800)
  })
})

describe("loanTableSubtitle", () => {
  const relative = { company: null, counterpartyName: "Jane Doe" }

  it.each([
    ["the counterparty of a borrowed loan", adminLoan(), "Globex Banque"],
    [
      "a granted loan before its counterparty",
      adminLoan({ ...relative, direction: "PRETE" }),
      "Prêt accordé · Jane Doe",
    ],
  ])("names %s", (_case, loan, expected) => {
    const subtitle = loanTableSubtitle(loan)

    expect(subtitle).toBe(expected)
  })
})

describe("nextLoanChargeOn", () => {
  it("moves to next month once the day has passed", () => {
    const next = nextLoanChargeOn(loanLine(), TODAY)

    expect(next).toEqual(isoDayToDate("2027-04-10"))
  })

  it("returns today when the charge falls today", () => {
    const next = nextLoanChargeOn(loanLine({ chargeDay: 15 }), TODAY)

    expect(next).toEqual(TODAY)
  })

  it("skips a suspension up to the next paid phase", () => {
    const loan = loanLine({ phases: suspendedThenResumed })

    const next = nextLoanChargeOn(loan, isoDayToDate("2027-04-15"))

    expect(next).toEqual(isoDayToDate("2027-10-10"))
  })

  it("waits for the first phase", () => {
    const next = nextLoanChargeOn(loanLine({ phases: [later] }), TODAY)

    expect(next).toEqual(isoDayToDate("2027-06-10"))
  })

  it.each([
    { reason: "once repaid", loan: loanLine({ balances: repaid }) },
    {
      reason: "when nothing is paid again",
      loan: loanLine({ phases: [loanPhaseLine(), { ...suspension, endsOn: null }] }),
    },
  ])("has none $reason", ({ loan }) => {
    const next = nextLoanChargeOn(loan, isoDayToDate("2027-04-15"))

    expect(next).toBeNull()
  })

  it("brings day 31 back to the month end", () => {
    const next = nextLoanChargeOn(loanLine({ chargeDay: 31 }), isoDayToDate("2027-02-10"))

    expect(next).toEqual(isoDayToDate("2027-02-28"))
  })
})

describe("repaidShare", () => {
  it("bounds the repaid share at zero", () => {
    const above = loanLine({ balances: [balance("2027-03-10", 950000)] })

    const shares = [repaidShare(above), repaidShare(loanLine())]

    expect(shares).toEqual([0, expect.closeTo(2 / 3)])
  })
})

describe("loanLenders", () => {
  const bank = { id: "bank", types: ["ETABLISSEMENT_FINANCIER" as const] }
  const supplier = { id: "supplier", types: ["FOURNISSEUR" as const] }
  const client = { id: "client", types: ["CLIENT_FINAL" as const] }

  it.each([
    ["the financial institutions only", null, [bank]],
    ["the company the loan already carries too", "supplier", [bank, supplier]],
  ])("offers %s", (_case, currentCompanyId, expected) => {
    const lenders = loanLenders([bank, supplier, client], currentCompanyId)

    expect(lenders).toEqual(expected)
  })
})

describe("balanceDayFor", () => {
  const statement = balance("2027-03-10", 300000)

  it.each([
    ["today once the amount differs", "2700", TODAY],
    ["the statement day for the same amount", "3000", statement.on],
    ["the statement day for the same amount written with cents", "3000,00", statement.on],
  ])("dates %s", (_case, typed, expected) => {
    const day = balanceDayFor(typed, statement, TODAY)

    expect(day).toEqual(expected)
  })
})
