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
    ["dev-card", ID, `/admin/dev/kanban?detail=${ID}`],
    ["dev-project", ID, `/admin/dev/projets/${ID}`],
    ["signal", ID, null],
  ])("gives the link of a record, none for a type without page (%s)", (entity, id, expected) => {
    const href = recordHref(entity, id)

    expect(href).toBe(expected)
  })

  it("links a finances record", () => {
    const records = ["loan", "loan-balance"]

    const hrefs = records.map((entity) => recordHref(entity, ID))

    expect(hrefs).toEqual([
      `/admin/dettes?detail=${ID}`,
      `/admin/finances/fiche/loan-balance/${ID}`,
    ])
  })
})
