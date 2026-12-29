import { describe, expect, it } from "vitest"

import {
  formatBalanceCents,
  formatBasisPoints,
  formatEuroCents,
  formatExactEuros,
  formatSignedEuros,
} from "./currency"

const plainSpaces = (text: string) => text.replace(/\s/g, " ")

describe("formatEuroCents", () => {
  it("formats cents to euros with two decimals", () => {
    const amounts = [1170000, 259273]

    const formatted = amounts.map((cents) => plainSpaces(formatEuroCents(cents)))

    expect(formatted).toEqual(["11 700,00 €", "2 592,73 €"])
  })
})

describe("formatBasisPoints", () => {
  it("formats basis points as a percentage", () => {
    const rates = [2580, 2000, 0]

    const formatted = rates.map((bp) => plainSpaces(formatBasisPoints(bp)))

    expect(formatted).toEqual(["25,8 %", "20 %", "0 %"])
  })
})

describe("formatSignedEuros", () => {
  it("signs whole euros and leaves a rounded zero unsigned", () => {
    const amounts = [70000, -170000, 0, -40]

    const formatted = amounts.map(formatSignedEuros)

    expect(formatted).toEqual(["+700\u00a0€", "−1\u202f700\u00a0€", "0\u00a0€", "0\u00a0€"])
  })
})

describe("formatBalanceCents", () => {
  it("writes an overdraft to the cent with the typographic minus", () => {
    const amounts = [-1850, 2_140_000]

    const formatted = amounts.map((cents) => formatBalanceCents(cents))

    expect(formatted).toEqual(["\u221218,50\u00a0€", "21\u202f400,00\u00a0€"])
  })
})

describe("formatExactEuros", () => {
  it("writes a negative amount with the minus sign of the gains", () => {
    const amounts = [-180000, -1850]

    const formatted = amounts.map(formatExactEuros)

    expect(formatted).toEqual(["−1\u202f800\u00a0€", "−18,50\u00a0€"])
  })
})
