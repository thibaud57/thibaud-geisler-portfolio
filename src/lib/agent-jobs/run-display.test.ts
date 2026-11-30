import type { RunStatus } from "@/generated/agent-os"
import { formatShortDateTime } from "@/lib/date-time"

import { failureText, RUN_STATUS_LABELS } from "./run-display"

describe("RUN_STATUS_LABELS", () => {
  it.each<[RunStatus, string]>([
    ["queued", "En file"],
    ["running", "En cours"],
    ["waiting", "En attente"],
    ["done", "Terminé"],
    ["failed", "Échec"],
    ["interrupted", "Interrompu"],
  ])("labels %s", (status, label) => {
    const result = RUN_STATUS_LABELS[status]

    expect(result).toBe(label)
  })
})

describe("failureText", () => {
  it("gives the reset time of an exhausted quota", () => {
    const text = failureText("quota_exhausted", new Date("2026-11-27T13:30:00Z"))

    expect(text).toBe(
      `quota atteint, reprise possible le ${formatShortDateTime(new Date("2026-11-27T13:30:00Z"))}`,
    )
  })

  it("states an exhausted quota without a reset time", () => {
    const text = failureText("quota_exhausted", null)

    expect(text).toBe("quota atteint")
  })

  it.each([
    ["authentication_lost", "session Claude déconnectée"],
    ["worker_lost", "session perdue"],
    ["screened", "contenu web refusé par le criblage"],
    ["screening_unavailable", "criblage indisponible"],
  ])("explains the known reason %s", (reason, expected) => {
    const text = failureText(reason, null)

    expect(text).toBe(expected)
  })

  it("falls back to a generic text for an unknown reason", () => {
    const text = failureText("new_reason", null)

    expect(text).toBe("erreur de la session")
  })

  it("falls back to a generic text without a reason", () => {
    const text = failureText(null, null)

    expect(text).toBe("erreur de la session")
  })
})
