import { describe, expect, it } from "vitest"

import {
  editableEuros,
  hundredths,
  notesField,
  optionalDateField,
  optionalSignedEuroCentsField,
} from "./fields"

describe("optionalDateField", () => {
  it("reads a day as the midnight UTC of a date column", () => {
    const result = optionalDateField.parse("2026-10-05")

    expect(result).toEqual(new Date("2026-10-05T00:00:00Z"))
  })

  it("reads an empty field as no date", () => {
    const result = optionalDateField.parse("")

    expect(result).toBeNull()
  })

  it.each(["2026-02-31", "2026-10-5"])(
    "rejects %s instead of rolling it over or shifting it by the time zone",
    (value) => {
      const result = optionalDateField.safeParse(value)

      expect(result.success).toBe(false)
    },
  )
})

describe("optionalSignedEuroCentsField", () => {
  const schema = optionalSignedEuroCentsField("Montant invalide")

  it.each([
    { typed: "600", cents: 60000 },
    { typed: "-250,50", cents: -25050 },
    { typed: "-0.29", cents: -29 },
    // Le signe que l'app affiche, tel qu'il se copie d'un montant à l'écran.
    { typed: "\u2212250,50", cents: -25050 },
    { typed: " ", cents: null },
  ])("reads '$typed' as $cents cents", ({ typed, cents }) => {
    const result = schema.parse(typed)

    expect(result).toBe(cents)
  })

  it.each(["-", "--1", "+5", "1e3", "-30000000"])("rejects %s", (typed) => {
    const result = schema.safeParse(typed)

    expect(result.success).toBe(false)
  })
})

describe("notesField", () => {
  it("counts a submitted line break as one character, as the field's maxlength does", () => {
    const notes = `${"a".repeat(99)}\r\n${"b".repeat(100)}`

    const result = notesField.parse(notes)

    expect(result).toBe(`${"a".repeat(99)}\n${"b".repeat(100)}`)
  })
})

describe("hundredths", () => {
  it.each([
    { stored: 2000, shown: "20" },
    { stored: 550, shown: "5.5" },
    { stored: 123_456, shown: "1234.56" },
    { stored: 0, shown: "0" },
    { stored: null, shown: "" },
  ])("shows the stored $stored as '$shown'", ({ stored, shown }) => {
    const result = hundredths(stored)

    expect(result).toBe(shown)
  })
})

describe("editableEuros", () => {
  it.each([
    { stored: 483_075, shown: "4830,75" },
    { stored: -25_050, shown: "-250,50" },
    { stored: -29, shown: "-0,29" },
    { stored: 60_000, shown: "600" },
    { stored: 0, shown: "0" },
    { stored: null, shown: "" },
  ])("fills a signed field holding $stored with '$shown'", ({ stored, shown }) => {
    const result = editableEuros(stored)

    expect(result).toBe(shown)
  })
})
