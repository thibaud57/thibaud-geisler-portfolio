import { withTarget } from "./jobs"

describe("withTarget", () => {
  it("appends the target to the label", () => {
    const result = withTarget("Enrichissement", "Acme")

    expect(result).toBe("Enrichissement · Acme")
  })

  it("keeps the label alone for an empty target", () => {
    const result = withTarget("Enrichissement", "")

    expect(result).toBe("Enrichissement")
  })
})
