import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { adminPlacement, placementLine, statement, TODAY } from "@/testing/finances"

import {
  formatGainRate,
  formatGap,
  gapPosition,
  isInvested,
  nextPaymentOn,
  proposedPaidIn,
  statementGain,
  suggestedPaidInCents,
  targetShareIssue,
  yearFigures,
} from "./placements"

const suggestedBetween = (previous: string, on: string) =>
  suggestedPaidInCents(placementLine(), isoDayToDate(previous), isoDayToDate(on))

describe("isInvested", () => {
  it.each([
    ["ACTIONS", true],
    ["OR", true],
    ["CRYPTO", true],
    ["EPARGNE", false],
    ["RETRAITE", false],
  ] as const)("reads the nature of %s from its category", (category, expected) => {
    const invested = isInvested(placementLine({ category }))

    expect(invested).toBe(expected)
  })
})

describe("targetShareIssue", () => {
  it.each([
    ["ACTIONS", 65, null],
    ["CRYPTO", null, "target_missing"],
    ["EPARGNE", null, null],
    ["EPARGNE", 10, "target_not_allowed"],
    ["RETRAITE", 10, "target_not_allowed"],
  ] as const)("judges %s with a target of %s", (category, targetShare, expected) => {
    const issue = targetShareIssue({ category, targetShare })

    expect(issue).toBe(expected)
  })
})

describe("suggestedPaidInCents", () => {
  it.each([
    ["a whole year", "2025-12-31", "2026-12-31", 12, 360000],
    ["the months since a year end", "2026-12-31", "2027-03-10", 2, 60000],
    ["the payment of the statement day", "2027-03-10", "2027-03-15", 1, 30000],
    ["nothing already counted by the previous statement", "2027-03-15", "2027-04-14", 0, 0],
  ])("counts %s", (_case, previous, on, payments, cents) => {
    const suggestion = suggestedBetween(previous, on)

    expect(suggestion).toEqual({ cents, payments })
  })

  it.each([
    ["2027-01-31", "2027-02-28", 1],
    ["2027-02-28", "2027-03-30", 0],
  ])("brings day 31 back to each month end after %s up to %s", (previous, on, payments) => {
    const placement = placementLine({ paymentDay: 31 })

    const suggestion = suggestedPaidInCents(placement, isoDayToDate(previous), isoDayToDate(on))

    expect(suggestion?.payments).toBe(payments)
  })

  it.each([
    ["without a monthly payment", placementLine({ monthlyPaymentCents: 0, paymentDay: null })],
    ["for a paused placement", placementLine({ status: "EN_PAUSE" })],
    ["for a closed placement", placementLine({ status: "CLOTURE" })],
  ])("suggests zero %s", (_case, placement) => {
    const suggestion = suggestedPaidInCents(placement, isoDayToDate("2026-12-31"), TODAY)

    expect(suggestion).toEqual({ cents: 0, payments: 0 })
  })

  it("has no suggestion for a first statement", () => {
    const suggestion = suggestedPaidInCents(placementLine(), null, TODAY)

    expect(suggestion).toBeNull()
  })
})

describe("proposedPaidIn", () => {
  // Relevés au 2026-12-31 et au 2025-12-31, ids `etf-statement-0` et `etf-statement-1`.
  const placement = adminPlacement()
  const [latest, oldest] = placement.statements

  it.each([
    ["after the latest statement", "2027-03-10", 2],
    ["between two statements", "2026-06-20", 6],
    ["on the day of a statement, from the one before it", "2026-12-31", 12],
  ])("counts the payments since the previous statement, dated %s", (_case, on, payments) => {
    const proposal = proposedPaidIn(placement, isoDayToDate(on))

    expect(proposal).toEqual({ payments, cents: payments * 30000 })
  })

  it("skips the edited statement when its date moves later", () => {
    const proposal = proposedPaidIn(placement, isoDayToDate("2027-03-10"), latest?.id)

    expect(proposal).toEqual({ payments: 14, cents: 420000 })
  })

  it.each([
    ["a statement dated before every other", "2025-06-30", undefined],
    ["the edited first statement", "2025-12-31", oldest?.id],
  ])("proposes nothing for %s", (_case, on, editedId) => {
    const proposal = proposedPaidIn(placement, isoDayToDate(on), editedId)

    expect(proposal).toBeNull()
  })
})

describe("statementGain", () => {
  const previous = statement("2026-12-31", 1850000, 360000)

  it.each([
    {
      title: "separates the gain from what was paid in",
      read: statement("2027-03-10", 1980000, 60000),
      cents: 70000,
      rate: 0.0366,
    },
    {
      title: "accepts a withdrawal",
      read: statement("2027-03-10", 1800000, -100000),
      cents: 50000,
      rate: 0.0286,
    },
  ])("$title", ({ read, cents, rate }) => {
    const gain = statementGain(read, previous)

    expect(gain).toEqual({ kind: "known", cents, rate: expect.closeTo(rate, 4) as unknown })
  })

  it("moves the gain when the paid-in amount is corrected", () => {
    const start = statement("2025-12-31", 1420000)

    const gains = [360000, 270000].map((paidInCents) =>
      statementGain(statement("2026-12-31", 1850000, paidInCents), start),
    )

    expect(gains).toEqual([
      { kind: "known", cents: 70000, rate: expect.closeTo(0.0393, 4) as unknown },
      { kind: "known", cents: 160000, rate: expect.closeTo(0.0947, 4) as unknown },
    ])
  })

  it.each([
    ["on a first statement", statement("2027-03-10", 1980000), null, "first"],
    ["without a paid-in amount", statement("2027-03-10", 1980000), previous, "paid_in_missing"],
  ])("has no gain %s", (_case, read, before, reason) => {
    const gain = statementGain(read, before)

    expect(gain).toEqual({ kind: "unknown", reason })
  })

  it.each([
    ["nothing was invested", statement("2027-03-10", 100, 0), statement("2026-12-31", 0), 100],
    [
      "the withdrawal exceeds the previous value",
      statement("2027-03-10", 0, -180000),
      statement("2026-12-31", 150000),
      30000,
    ],
  ])("keeps the amount but no rate when %s", (_case, read, before, cents) => {
    const gain = statementGain(read, before)

    expect(gain).toEqual({ kind: "known", cents, rate: null })
  })
})

describe("yearFigures", () => {
  const start = statement("2026-12-31", 1850000, 360000)

  it.each([
    {
      title: "adds up the paid-in amounts up to the last value of the year",
      placement: placementLine({
        statements: [
          statement("2027-03-10", 1980000, 60000),
          statement("2027-01-31", 1900000, 30000),
          start,
        ],
      }),
      year: 2027,
      expected: {
        kind: "known",
        paidInCents: 90000,
        gainCents: 40000,
        rate: expect.closeTo(0.0206, 4) as unknown,
      },
    },
    {
      title: "has no rate when nothing was invested",
      placement: placementLine({
        statements: [statement("2027-03-10", 0, 0), statement("2026-12-31", 0)],
      }),
      year: 2027,
      expected: { kind: "known", paidInCents: 0, gainCents: 0, rate: null },
    },
    {
      title: "reads a past year from its own statements, whatever came after",
      placement: placementLine({
        statements: [
          statement("2027-03-10", 1980000, 60000),
          start,
          statement("2025-12-31", 1420000),
        ],
      }),
      year: 2026,
      expected: {
        kind: "known",
        paidInCents: 360000,
        gainCents: 70000,
        rate: expect.closeTo(0.0393, 4) as unknown,
      },
    },
    {
      title: "is empty without a statement in the year",
      placement: placementLine(),
      year: 2027,
      expected: { kind: "empty" },
    },
  ])("$title", ({ placement, year, expected }) => {
    const figures = yearFigures(placement, year)

    expect(figures).toEqual(expected)
  })

  it.each([
    ["a lone first statement", [statement("2027-02-01", 500000)], "first", null],
    [
      "a first statement followed by others",
      [statement("2027-03-10", 560000, 60000), statement("2027-01-31", 500000)],
      "no_start",
      60000,
    ],
    [
      "a paid-in amount left on the first statement",
      [statement("2027-03-10", 560000, 60000), statement("2027-01-31", 500000, 30000)],
      "no_start",
      60000,
    ],
    [
      "a first statement and a later amount missing",
      [
        statement("2027-03-10", 560000),
        statement("2027-02-10", 530000, 30000),
        statement("2027-01-31", 500000),
      ],
      "no_start",
      null,
    ],
    [
      "a single statement in the year, followed by later ones",
      [statement("2028-01-31", 560000, 60000), statement("2027-12-31", 500000)],
      "no_start",
      null,
    ],
    [
      "a paid-in amount missing after the start",
      [statement("2027-03-10", 1980000), statement("2027-01-31", 1900000, 30000), start],
      "paid_in_missing",
      null,
    ],
  ])("is unknown with %s", (_case, statements, reason, paidInCents) => {
    const figures = yearFigures(placementLine({ statements }), 2027)

    expect(figures).toEqual({ kind: "unknown", reason, paidInCents })
  })
})

describe("nextPaymentOn", () => {
  it.each([
    ["keeps the reading day", 15, "2027-03-15", "2027-03-15"],
    ["moves to next month once the day has passed", 10, "2027-03-15", "2027-04-10"],
    ["brings day 31 back to the month end", 31, "2027-02-10", "2027-02-28"],
  ])("%s", (_case, paymentDay, today, expected) => {
    const next = nextPaymentOn(placementLine({ paymentDay }), isoDayToDate(today))

    expect(next).toEqual(isoDayToDate(expected))
  })

  it.each([
    ["for a paused placement", placementLine({ status: "EN_PAUSE" })],
    ["without a monthly payment", placementLine({ monthlyPaymentCents: 0 })],
  ])("has none %s", (_case, placement) => {
    const next = nextPaymentOn(placement, TODAY)

    expect(next).toBeNull()
  })
})

describe("formatGainRate", () => {
  it("signs a rate with one decimal and leaves zero unsigned", () => {
    const rates = [0.0366, -0.005, -0.0001]

    const formatted = rates.map(formatGainRate)

    expect(formatted).toEqual(["+3,7\u00a0%", "−0,5\u00a0%", "0,0\u00a0%"])
  })
})

describe("gapPosition", () => {
  it.each([
    [0, "sur la cible"],
    [0.4, "sur la cible"],
    [-0.4, "sur la cible"],
    [-0.5, "sous la cible"],
    [0.5, "au-dessus de la cible"],
    [-10, "sous la cible"],
  ])("reads a gap of %s points as « %s »", (points, expected) => {
    const position = gapPosition(points)

    expect(position).toBe(expected)
  })
})

describe("formatGap", () => {
  it("signs whole points and agrees the unit", () => {
    const gaps = [5, -10, 1, -1.5, -0.4]

    const formatted = gaps.map(formatGap)

    expect(formatted).toEqual([
      "+5\u00a0pts",
      "−10\u00a0pts",
      "+1\u00a0pt",
      "−2\u00a0pts",
      "0\u00a0pt",
    ])
  })
})
