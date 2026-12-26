import { describe, expect, it } from "vitest"

import {
  compareDevCards,
  devBoardColumns,
  devCardRef,
  devCardsWithinPeriod,
  openCardCount,
  parseDevCardRef,
} from "./dev-cards"

const changedOn = (day: number) => new Date(Date.UTC(2026, 0, day))

describe("compareDevCards", () => {
  it("sorts cards by priority, then by latest change", () => {
    const cards = [
      { priority: "BASSE", updatedAt: changedOn(9) },
      { priority: "HAUTE", updatedAt: changedOn(1) },
      { priority: "MOYENNE", updatedAt: changedOn(5) },
      { priority: "HAUTE", updatedAt: changedOn(3) },
    ] as const

    const sorted = cards.toSorted(compareDevCards)

    expect(
      sorted.map(({ priority, updatedAt }) => `${priority} ${updatedAt.getUTCDate()}`),
    ).toEqual(["HAUTE 3", "HAUTE 1", "MOYENNE 5", "BASSE 9"])
  })
})

describe("devCardRef", () => {
  it("shows a card number with its prefix", () => {
    expect(devCardRef(22)).toBe("C-22")
  })
})

describe("parseDevCardRef", () => {
  it.each(["C-22", "c-22", " 22 "])("reads the card number of %s", (query) => {
    expect(parseDevCardRef(query)).toBe(22)
  })

  it.each(["C-22a", "alertes", "", "C-", "-22"])("reads no card number in %s", (query) => {
    expect(parseDevCardRef(query)).toBeNull()
  })
})

describe("openCardCount", () => {
  it("counts every card that is not done", () => {
    const count = openCardCount([{ status: "PRET" }, { status: "EN_COURS" }, { status: "FAIT" }])

    expect(count).toBe(2)
  })
})

describe("devCardsWithinPeriod", () => {
  const now = new Date(2026, 8, 27, 12, 0)
  const daysAgo = (days: number) => new Date(2026, 8, 27 - days, 9, 0)

  interface Dated {
    readonly status: "BACKLOG" | "FAIT"
    readonly updatedAt: Date
  }

  const recent = { status: "FAIT", updatedAt: daysAgo(2) } as const

  it.each<{ said: string; cards: readonly Dated[]; period: "30" | "all"; kept: readonly Dated[] }>([
    {
      said: "drops a done card older than the period",
      cards: [{ status: "FAIT", updatedAt: daysAgo(31) }, recent],
      period: "30",
      kept: [recent],
    },
    {
      said: "keeps an open card whatever its age",
      cards: [{ status: "BACKLOG", updatedAt: daysAgo(31) }],
      period: "30",
      kept: [{ status: "BACKLOG", updatedAt: daysAgo(31) }],
    },
    {
      said: "shows every done card on the whole period",
      cards: [{ status: "FAIT", updatedAt: daysAgo(400) }],
      period: "all",
      kept: [{ status: "FAIT", updatedAt: daysAgo(400) }],
    },
  ])("$said", ({ cards, period, kept }) => {
    const shown = devCardsWithinPeriod(cards, period, now)

    expect(shown).toEqual(kept)
  })
})

describe("devBoardColumns", () => {
  it("keeps every column in order, empty ones included", () => {
    const cards = [{ status: "EN_REVUE" }, { status: "BACKLOG" }] as const

    const columns = devBoardColumns(cards)

    expect(columns.map(({ status, items }) => `${status} ${items.length}`)).toEqual([
      "BACKLOG 1",
      "PRET 0",
      "EN_COURS 0",
      "EN_REVUE 1",
      "FAIT 0",
    ])
  })
})
