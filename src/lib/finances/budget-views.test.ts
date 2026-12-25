import { describe, expect, it } from "vitest"

import { adminPurchase } from "@/testing/comptabilite"
import { adminExpense, adminLoan, loanPhaseLine } from "@/testing/finances"

import {
  BUDGET_GROUP_LABELS,
  BUDGET_VIEWS,
  budgetIndicators,
  budgetRows,
  budgetTotals,
  budgetVitalCents,
  expensesOf,
  groupMeta,
  loanRowSubtitle,
  monthlyBreakdown,
  oneOffPurchases,
  rowAmountCents,
  rowFirstChargeOn,
  rowGroup,
  showsGroups,
  toExpenseRow,
  toLoanRow,
  toPurchaseRow,
  viewRows,
} from "./budget-views"

const TODAY = new Date("2027-03-15")

const INSURANCE = toExpenseRow(
  adminExpense({
    id: "insurance",
    name: "Assurance habitation",
    usage: "PERSO",
    category: "ASSURANCE",
    amountCents: 3000,
    firstChargeOn: new Date("2026-10-20"),
  }),
)

const HOSTING = toExpenseRow(adminExpense())

const CONDO_FEES = toExpenseRow(
  adminExpense({
    id: "condo-fees",
    name: "Charges de copropriété",
    usage: "PERSO",
    category: "LOGEMENT",
    frequency: "TRIMESTRIEL",
    amountCents: 24000,
    firstChargeOn: new Date("2026-01-31"),
  }),
)

const ENDED_GYM = toExpenseRow(
  adminExpense({
    id: "gym",
    name: "Salle de sport",
    usage: "PERSO",
    category: "LOISIRS",
    amountCents: 3000,
    firstChargeOn: new Date("2026-01-16"),
    endsOn: new Date("2027-02-28"),
  }),
)

const weekly = (id: string) =>
  toExpenseRow(adminExpense({ id, frequency: "HEBDOMADAIRE", amountCents: 9500 }))

const STARTING_ROWS = [INSURANCE, HOSTING, CONDO_FEES]

const SCREEN = toPurchaseRow(adminPurchase({ id: "screen" }))

const STARTING_EXPENSES = expensesOf(STARTING_ROWS)

const CAR = toLoanRow(adminLoan())

const STARTING_DATA = {
  expenses: STARTING_EXPENSES,
  loans: [adminLoan()],
  purchases: [adminPurchase({ id: "screen" })],
}

// Suspendu au jour de lecture, la mensualité reprenant au prélèvement du 10 octobre 2027.
const suspendedLoan = ({ insuranceCents = 0, resumes = true } = {}) =>
  adminLoan({
    phases: [
      loanPhaseLine({ endsOn: new Date("2027-02-28") }),
      loanPhaseLine({
        nature: "SUSPENSION",
        startsOn: new Date("2027-03-01"),
        endsOn: resumes ? new Date("2027-09-30") : null,
        paymentCents: 0,
        insuranceCents,
      }),
      ...(resumes ? [loanPhaseLine({ startsOn: new Date("2027-10-01") })] : []),
    ],
    balances: [{ on: new Date("2027-02-10"), balanceCents: 300000 }],
  })

describe("budget views", () => {
  it("totals the three starting expenses", () => {
    const indicators = BUDGET_VIEWS.map((view) => budgetIndicators(view, STARTING_ROWS, TODAY))

    expect(indicators).toMatchObject([
      { monthlyCents: 21800, yearlyCents: 261600 },
      { monthlyCents: 11000, yearlyCents: 132000 },
      { monthlyCents: 10800, yearlyCents: 129600 },
      { monthlyCents: 0, yearlyCents: 0 },
    ])
  })

  it("sums before rounding", () => {
    const totals = budgetTotals([weekly("groceries"), weekly("market")], TODAY)

    expect(totals).toEqual({ monthlyCents: 82333, yearlyCents: 988000 })
  })

  it("leaves an ended expense out of every total but keeps its row", () => {
    const rows = viewRows("perso", [INSURANCE, ENDED_GYM])

    expect(rows).toEqual([INSURANCE, ENDED_GYM])
    expect(budgetIndicators("perso", rows, TODAY)).toEqual({
      monthlyCents: 3000,
      yearlyCents: 36000,
      vitalCents: 3000,
      next: { on: new Date("2027-03-20"), name: "Assurance habitation", amountCents: 3000 },
    })
    expect(groupMeta(rows, TODAY)).toBe("2 lignes · 30,00\u00a0€ par mois")
  })

  it("shows the vital minimum on the all and perso views only", () => {
    const vital = BUDGET_VIEWS.map(
      (view) => budgetIndicators(view, STARTING_ROWS, TODAY).vitalCents,
    )

    expect(vital).toEqual([21800, 11000, null, null])
  })

  it("picks the earliest next charge of the view", () => {
    const unscheduled = toExpenseRow(adminExpense({ id: "haircut", firstChargeOn: null }))

    const all = budgetIndicators("all", [CONDO_FEES, HOSTING, INSURANCE], TODAY)
    const pro = budgetIndicators("pro", STARTING_ROWS, TODAY)
    const none = budgetIndicators("all", [unscheduled, ENDED_GYM], TODAY)

    expect(all.next).toEqual({
      on: new Date("2027-03-20"),
      name: "Assurance habitation",
      amountCents: 3000,
    })
    expect(pro.next).toEqual({
      on: new Date("2027-04-01"),
      name: "Hébergement web",
      amountCents: 10800,
    })
    expect(none.next).toBeNull()
  })

  it("keeps the first row when two next charges fall on the same day", () => {
    const antivirus = toExpenseRow(
      adminExpense({ id: "antivirus", name: "Antivirus", amountCents: 500 }),
    )

    const { next } = budgetIndicators("all", [HOSTING, antivirus], TODAY)

    expect(next).toEqual({
      on: new Date("2027-04-01"),
      name: "Hébergement web",
      amountCents: 10800,
    })
  })

  it("lists as one-off the purchases of the year without a budget line", () => {
    const kept = adminPurchase({ id: "kept", issuedOn: new Date("2027-01-12") })
    const lastYear = adminPurchase({ id: "last-year", issuedOn: new Date("2026-12-20") })
    const tied = adminPurchase({
      id: "tied",
      expense: { id: adminExpense().id, name: "Hébergement web" },
    })

    const oneOff = oneOffPurchases([kept, lastYear, tied], TODAY)

    expect(oneOff).toEqual([kept])
  })

  it("keeps one-off purchases out of the monthly cost and the vital minimum", () => {
    const rows = [...STARTING_ROWS, SCREEN]

    const totals = budgetTotals(rows, TODAY)
    const indicators = budgetIndicators("all", rows, TODAY)

    expect(totals).toEqual(budgetTotals(STARTING_ROWS, TODAY))
    expect(indicators).toEqual(budgetIndicators("all", STARTING_ROWS, TODAY))
    expect(groupMeta([SCREEN], TODAY)).toBe(
      "1 achat · 1\u202f200,00\u00a0€ TTC en 2027, hors coût mensuel",
    )
  })

  it("shows one-off purchases on the all and pro views only", () => {
    const shown = BUDGET_VIEWS.map((view) => viewRows(view, [HOSTING, SCREEN]).includes(SCREEN))

    expect(shown).toEqual([true, false, true, false])
  })

  it("writes the group meta in singular and plural", () => {
    const metas = [[INSURANCE], STARTING_ROWS].map((rows) => groupMeta(rows, TODAY))

    expect(metas).toEqual(["1 ligne · 30,00\u00a0€ par mois", "3 lignes · 218,00\u00a0€ par mois"])
  })

  it("adds owed loans to the all and perso views", () => {
    const rows = budgetRows(STARTING_DATA, TODAY)

    const monthly = BUDGET_VIEWS.map(
      (view) => budgetTotals(viewRows(view, rows), TODAY).monthlyCents,
    )

    expect(monthly).toEqual([47200, 36400, 10800, 25400])
    expect([...new Set(rows.map(rowGroup))]).toEqual(["expenses", "loans", "purchases"])
    expect(Object.values(BUDGET_GROUP_LABELS)).toEqual(["Dépenses", "Prêts", "Achats ponctuels"])
    expect(groupMeta([CAR], TODAY)).toBe("1 ligne · 254,00\u00a0€ par mois")
  })

  it("counts twelve current payments a year for a loan row", () => {
    const totals = budgetTotals([CAR], TODAY)

    expect(totals).toEqual({ monthlyCents: 25400, yearlyCents: 304800 })
  })

  it("adds current loan payments to the vital minimum", () => {
    const vital = budgetVitalCents(STARTING_EXPENSES, [adminLoan()], TODAY)

    expect(vital).toBe(47200)
  })

  it.each([
    { insuranceCents: 0, amountCents: 0 },
    { insuranceCents: 400, amountCents: 400 },
  ])(
    "shows a suspended loan at $amountCents cents with its resume month",
    ({ insuranceCents, amountCents }) => {
      const loan = suspendedLoan({ insuranceCents })

      const subtitle = loanRowSubtitle(loan, TODAY)

      expect(subtitle).toBe("Reprend en octobre 2027")
      expect(rowAmountCents(toLoanRow(loan), TODAY)).toBe(amountCents)
    },
  )

  it("says only Suspendu when nothing resumes", () => {
    const subtitle = loanRowSubtitle(suspendedLoan({ resumes: false }), TODAY)

    expect(subtitle).toBe("Suspendu")
  })

  it("names the counterparty of a loan that is not suspended", () => {
    const relative = adminLoan({ company: null, counterpartyName: "Jane Doe" })

    const subtitles = [adminLoan(), relative].map((loan) => loanRowSubtitle(loan, TODAY))

    expect(subtitles).toEqual(["Globex Banque", "Jane Doe"])
  })

  it("takes the start of a loan as its first charge", () => {
    const rows = [HOSTING, CAR, SCREEN]

    const firstCharges = rows.map(rowFirstChargeOn)

    expect(firstCharges).toEqual([new Date("2026-09-01"), new Date("2025-03-10"), null])
  })

  it("leaves out repaid and granted loans", () => {
    const loans = [
      adminLoan({
        id: "repaid",
        balances: [{ on: new Date("2027-03-10"), balanceCents: 0 }],
      }),
      adminLoan({ id: "granted", direction: "PRETE" }),
    ]

    const rows = budgetRows({ expenses: STARTING_EXPENSES, loans, purchases: [] }, TODAY)

    expect(rows.map(rowGroup)).toEqual(["expenses", "expenses", "expenses"])
    expect(budgetVitalCents(STARTING_EXPENSES, loans, TODAY)).toBe(21800)
  })

  it("lists loans alone on the prets view, without groups or vital minimum", () => {
    const rows = budgetRows(STARTING_DATA, TODAY)

    const shown = viewRows("prets", rows)

    expect(shown).toEqual([CAR])
    expect(BUDGET_VIEWS.map(showsGroups)).toEqual([true, true, true, false])
    expect(budgetIndicators("prets", rows, TODAY).vitalCents).toBeNull()
  })

  it("breaks the monthly cost down from two groups on", () => {
    const rows = budgetRows(STARTING_DATA, TODAY)

    const hints = BUDGET_VIEWS.map((view) => monthlyBreakdown(viewRows(view, rows), TODAY))

    expect(hints).toEqual([
      "218,00\u00a0€ de dépenses, 254,00\u00a0€ de prêts",
      "110,00\u00a0€ de dépenses, 254,00\u00a0€ de prêts",
      null,
      null,
    ])
  })

  it("takes the next charge of a loan into the indicator", () => {
    const sooner = toLoanRow(adminLoan({ chargeDay: 18 }))

    const { next } = budgetIndicators("all", [...STARTING_ROWS, sooner], TODAY)

    expect(next).toEqual({ on: new Date("2027-03-18"), name: "Prêt auto", amountCents: 25400 })
  })

  it("announces the payment due on the day a suspended loan is charged again", () => {
    const { next } = budgetIndicators("prets", [toLoanRow(suspendedLoan())], TODAY)

    expect(next).toEqual({ on: new Date("2027-10-10"), name: "Prêt auto", amountCents: 25400 })
  })
})
