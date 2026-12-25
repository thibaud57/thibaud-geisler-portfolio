import { describe, expect, it } from "vitest"

import { hundredths, notesField, optionalDateField } from "./fields"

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
