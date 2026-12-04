import type { RunStatus } from "@/generated/agent-os"

import { RUN_STATUS_ICONS, RUN_STATUS_TONES } from "./run-status-display"

describe("run status glyphs and tones", () => {
  it.each<[RunStatus, string]>([
    ["queued", "text-muted-foreground"],
    ["running", "text-warning"],
    ["waiting", "text-info"],
    ["done", "text-success"],
    ["failed", "text-destructive"],
    ["interrupted", "text-muted-foreground"],
  ])("colors the glyph of %s with %s", (status, tone) => {
    const result = RUN_STATUS_TONES[status]

    expect(result).toBe(tone)
  })

  it("gives each status its own glyph", () => {
    const result = new Set(Object.values(RUN_STATUS_ICONS))

    expect(result.size).toBe(6)
  })
})
