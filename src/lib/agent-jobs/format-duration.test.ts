import { formatStepDuration } from "./format-duration"

describe("formatStepDuration", () => {
  it.each([
    [300, "0,3 s"],
    [9_950, "10 s"],
    [12_000, "12 s"],
    [60_000, "1 min"],
    [100_000, "1 min 40 s"],
  ])("formats %i ms as %s", (durationMs, expected) => {
    const result = formatStepDuration(durationMs)

    expect(result).toBe(expected)
  })
})
