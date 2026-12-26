import { describe, expect, it } from "vitest"

import { followUpScope } from "./follow-up-scope"

describe("followUpScope", () => {
  it("gives the same scope to the same attachments in another order", () => {
    const first = followUpScope("run-1", "Ajoute le secteur", ["piece-1", "piece-2"])

    const second = followUpScope("run-1", "Ajoute le secteur", ["piece-2", "piece-1"])

    expect(second).toBe(first)
  })

  it("gives another scope with one more attachment", () => {
    const first = followUpScope("run-1", "Ajoute le secteur", ["piece-1"])

    const second = followUpScope("run-1", "Ajoute le secteur", ["piece-1", "piece-2"])

    expect(second).not.toBe(first)
  })
})
