import type { RunStatus } from "@/generated/agent-os"
import type { Tone } from "@/lib/tone"

import { RUN_STATUS_ICONS, RUN_STATUS_TONES } from "./run-status-display"

describe("run status glyphs and tones", () => {
  it.each<[RunStatus, Tone]>([
    ["queued", "muted"],
    ["running", "info"],
    ["waiting", "warning"],
    ["done", "success"],
    ["failed", "destructive"],
    ["interrupted", "muted"],
  ])("colors the glyph of %s with %s", (status, tone) => {
    const result = RUN_STATUS_TONES[status]

    expect(result).toBe(tone)
  })

  it("gives each status its own glyph", () => {
    const result = new Set(Object.values(RUN_STATUS_ICONS))

    expect(result.size).toBe(6)
  })
})
