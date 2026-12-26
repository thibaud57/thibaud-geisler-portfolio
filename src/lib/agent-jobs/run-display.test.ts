import type { RunStatus } from "@/generated/agent-os"
import { zFailureReason } from "@/generated/agent-os/zod.gen"
import { formatShortDateTime } from "@/lib/date-time"

import { failureText, RUN_STATUS_LABELS, standaloneFailureText } from "./run-display"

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
  const resetsAt = new Date("2026-11-27T13:30:00Z")

  it.each([
    {
      said: "gives the reset time of an exhausted quota",
      reset: resetsAt,
      expected: `quota atteint, reprise possible le ${formatShortDateTime(resetsAt)}`,
    },
    {
      said: "states an exhausted quota without a reset time",
      reset: null,
      expected: "quota atteint",
    },
  ])("$said", ({ reset, expected }) => {
    const text = failureText("quota_exhausted", reset)

    expect(text).toBe(expected)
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

  it("names every failure reason of the contract", () => {
    const unnamed = zFailureReason.options.filter(
      (reason) => failureText(reason, null) === "erreur de la session",
    )

    expect(unnamed).toEqual([])
  })

  it.each([
    ["an unknown reason", "new_reason"],
    ["no reason", null],
  ])("falls back to a generic text for %s", (_label, reason) => {
    const text = failureText(reason, null)

    expect(text).toBe("erreur de la session")
  })
})

describe("standaloneFailureText", () => {
  it.each([
    ["scanner_failed", "Scanner d'audit en échec"],
    [null, "Erreur de la session"],
  ])("opens the reason %s with a capital when it stands alone", (reason, expected) => {
    const text = standaloneFailureText(reason, null)

    expect(text).toBe(expected)
  })
})
