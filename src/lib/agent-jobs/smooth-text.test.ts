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

  it("never reveals slower than one character every five milliseconds", () => {
    const length = revealedLength(
      { shown: 0, total: 20 },
      10 * SMOOTH_MAX_CHAR_INTERVAL_MS,
      LIVE_GAP_MS,
    )

    expect(length).toBe(10)
  })

  it("shows everything after a hidden tab", () => {
    const length = revealedLength({ shown: 0, total: 50_000 }, 60_000, LIVE_GAP_MS)

    expect(length).toBe(50_000)
  })

  it("shows a replayed burst whole", () => {
    const length = revealedLength({ shown: 0, total: 5000 }, 0, SMOOTH_BURST_MS - 1)

    expect(length).toBe(5000)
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
