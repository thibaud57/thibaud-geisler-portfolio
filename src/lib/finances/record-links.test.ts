import { describe, expect, it } from "vitest"

import { financeRecordHref } from "./record-links"

const ID = "0192f2c0-0000-7000-8000-0000000000a1"

describe("financeRecordHref", () => {
  it.each([
    ["expense", `/admin/budget?detail=${ID}`],
    ["loan", `/admin/dettes?detail=${ID}`],
    ["placement", `/admin/investissement?detail=${ID}`],
    ["bank-account", `/admin/tresorerie?detail=${ID}`],
    ["forecast-scenario", "/admin/previsionnel"],
  ] as const)("links each simple record to its detail view (%s)", (entity, expected) => {
    const href = financeRecordHref(entity, ID)

    expect(href).toBe(expected)
  })

  it.each(["loan-phase", "loan-balance", "loan-document", "placement-statement"] as const)(
    "links a child to the redirect page (%s)",
    (entity) => {
      const href = financeRecordHref(entity, ID)

      expect(href).toBe(`/admin/finances/fiche/${entity}/${ID}`)
    },
  )

  it.each([
    ["expense", `${ID}&detail=autre`],
    ["loan", "loan-1"],
    ["forecast-scenario", ""],
    ["loan-phase", "../../cles-api"],
    ["placement-statement", `${ID}?x=1`],
  ] as const)("links nothing for a malformed id (%s %j)", (entity, id) => {
    const href = financeRecordHref(entity, id)

    expect(href).toBeNull()
  })
})
