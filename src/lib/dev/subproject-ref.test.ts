import { describe, expect, it } from "vitest"

import { parseSubprojectRef } from "./subproject-ref"

describe("parseSubprojectRef", () => {
  it("splits a sub-project reference into its feature, number and paths", () => {
    const parsed = parseSubprojectRef("alertes/01-schema")

    expect(parsed).toEqual({
      featureSlug: "alertes",
      number: "01",
      slug: "schema",
      specPath: "docs/superpowers/specs/alertes/01-schema-design.md",
      planPath: "docs/superpowers/plans/alertes/01-schema.md",
    })
  })
})
