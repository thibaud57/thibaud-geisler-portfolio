import { formatStepDuration } from "./format-duration"

describe("formatStepDuration", () => {
  it.each([
    [300, "0,3 s"],
    [9_950, "10 s"],
    [12_000, "12 s"],
    [60_000, "1 min"],
    [100_000, "1 min 40 s"],
    [3_600_000, "1 h"],
    [3_900_000, "1 h 05"],
    [6_150_000, "1 h 42"],
  ])("formats %i ms as %s", (durationMs, expected) => {
    const result = formatStepDuration(durationMs)

    expect(result).toBe(expected)
  })
})
