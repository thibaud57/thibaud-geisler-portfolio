import { describe, expect, it } from "vitest"

import {
  displayedText,
  revealedLength,
  revealedText,
  SMOOTH_BURST_MS,
  SMOOTH_DRAIN_MS,
  SMOOTH_MAX_CHAR_INTERVAL_MS,
} from "./smooth-text"

const LIVE_GAP_MS = SMOOTH_DRAIN_MS

describe("revealedLength", () => {
  it("drains the backlog within one block period", () => {
    const reveal = { shown: 100, total: 2100 }

    const lengths = [SMOOTH_DRAIN_MS / 2, SMOOTH_DRAIN_MS].map((elapsed) =>
      revealedLength(reveal, elapsed, LIVE_GAP_MS),
    )

    expect(lengths).toEqual([1100, 2100])
  })

  it.each([
    {
      said: "never reveals slower than one character every five milliseconds",
      total: 20,
      elapsed: 10 * SMOOTH_MAX_CHAR_INTERVAL_MS,
      gap: LIVE_GAP_MS,
      expected: 10,
    },
    {
      said: "shows everything after a hidden tab",
      total: 50_000,
      elapsed: 60_000,
      gap: LIVE_GAP_MS,
      expected: 50_000,
    },
    {
      said: "shows a replayed burst whole",
      total: 5000,
      elapsed: 0,
      gap: SMOOTH_BURST_MS - 1,
      expected: 5000,
    },
  ])("$said", ({ total, elapsed, gap, expected }) => {
    const length = revealedLength({ shown: 0, total }, elapsed, gap)

    expect(length).toBe(expected)
  })
})

describe("revealedText", () => {
  it("never cuts a surrogate pair", () => {
    const texts = [2, 3].map((length) => revealedText("a🙂b", length))

    expect(texts).toEqual(["a🙂", "a🙂"])
  })
})

describe("displayedText", () => {
  it.each([
    ["keeps the shown start of a message still growing", "Je lis les docs.", "Je lis", "Je lis"],
    ["shows a text that does not extend the shown one whole", "Docs lues.", "Je lis", "Docs lues."],
  ])("%s", (_, markdown, shown, expected) => {
    const result = displayedText(markdown, shown)

    expect(result).toBe(expected)
  })
})
