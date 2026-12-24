import { describe, expect, it } from "vitest"

import { recordHref } from "./record-href"

const ID = "019b2c00-0000-7000-8000-000000000201"

describe("recordHref", () => {
  it.each([
    ["company", ID, `/admin/entreprises?detail=${ID}`],
    ["lead", ID, `/admin/leads?detail=${ID}`],
    ["engagement-journal", ID, `/admin/historique/${ID}`],
    ["workstream", ID, `/admin/missions/fiche/workstream/${ID}`],
    ["urssaf-declaration", "urssaf:2027-02", "/admin/declarations/urssaf?detail=urssaf:2027-02"],
  ])("links a record to its page (%s)", (entity, id, expected) => {
    const href = recordHref(entity, id)

    expect(href).toBe(expected)
  })

  it("has no link for a type without page", () => {
    const href = recordHref("signal", ID)

    expect(href).toBeNull()
  })
})
