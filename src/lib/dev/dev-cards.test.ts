import { describe, expect, it } from "vitest"

import { compareDevCards, devCardRef, parseDevCardRef } from "./dev-cards"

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
