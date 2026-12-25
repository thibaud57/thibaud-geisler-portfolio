import { describe, expect, it } from "vitest"

import { adminPurchase } from "@/testing/comptabilite"
import { adminExpense } from "@/testing/finances"

import {
  BUDGET_VIEWS,
  budgetIndicators,
  budgetTotals,
  groupMeta,
  oneOffPurchases,
  toExpenseRow,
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

describe("budget views", () => {
  it("totals the three starting expenses", () => {
    const indicators = BUDGET_VIEWS.map((view) => budgetIndicators(view, STARTING_ROWS, TODAY))

    expect(indicators).toMatchObject([
      { monthlyCents: 21800, yearlyCents: 261600 },
      { monthlyCents: 11000, yearlyCents: 132000 },
      { monthlyCents: 10800, yearlyCents: 129600 },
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

    expect(vital).toEqual([21800, 11000, null])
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

    expect(shown).toEqual([true, false, true])
  })

  it("writes the group meta in singular and plural", () => {
    const metas = [[INSURANCE], STARTING_ROWS].map((rows) => groupMeta(rows, TODAY))

    expect(metas).toEqual(["1 ligne · 30,00\u00a0€ par mois", "3 lignes · 218,00\u00a0€ par mois"])
  })
})
