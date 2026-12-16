import { describe, expect, it } from "vitest"

import {
  formatDailyRate,
  formatDayCount,
  formatDays,
  formatStartMonth,
  rhythmLines,
  toMonthValue,
} from "./opportunities"

describe("formatDays", () => {
  it("formats half days with a French comma", () => {
    expect(formatDayCount(39.5)).toBe("39,5")
    expect(formatDays(39.5)).toBe("39,5 j")
    expect(formatDays(60)).toBe("60 j")
  })
})

describe("formatDailyRate", () => {
  it("groups thousands like the mission screens", () => {
    expect(formatDailyRate(1200)).toBe("1 200 €")
    expect(formatDailyRate(null)).toBeNull()
  })
})

describe("formatStartMonth", () => {
  it("shows the start month without shifting it to the previous month", () => {
    const firstOfApril = new Date("2026-04-01T00:00:00.000Z")

    const label = formatStartMonth(firstOfApril)
    const value = toMonthValue(firstOfApril)

    expect(label).toBe("avril 2026")
    expect(value).toBe("2026-04")
  })
})

describe("rhythmLines", () => {
  it.each([
    [5, 2, { primary: "5 j", secondary: "2 j site" }],
    [4, null, { primary: "4 j", secondary: null }],
    [null, 2, { primary: "2 j site", secondary: null }],
    [null, null, null],
  ] as const)("splits %s days with %s on site", (daysPerWeek, onSiteDays, expected) => {
    const lines = rhythmLines(daysPerWeek, onSiteDays)

    expect(lines).toEqual(expected)
  })
})
