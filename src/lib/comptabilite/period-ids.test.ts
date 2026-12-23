import { describe, expect, it } from "vitest"

import { isoDayToDate as day } from "@/lib/date-time"

import { formatPeriodId, parsePeriodId, type PeriodId } from "./period-ids"

describe("period ids", () => {
  it("formats and parses URSSAF and VAT period ids", () => {
    const periods: PeriodId[] = [
      { kind: "urssaf", month: day("2027-02-01") },
      { kind: "vat", declarationKind: "CA3_MENSUELLE", periodStart: day("2027-01-01") },
    ]

    const ids = periods.map(formatPeriodId)

    expect(ids).toEqual(["urssaf:2027-02", "vat:CA3_MENSUELLE:2027-01-01"])
    expect(ids.map(parsePeriodId)).toEqual(periods)
  })

  it.each([
    ["a thirteenth month", "urssaf:2027-13"],
    ["an unknown return kind", "vat:FOO:2027-01-01"],
    ["a day its month lacks", "vat:CA3_MENSUELLE:2027-02-31"],
    ["trailing text", "urssaf:2027-02 ; drop"],
    ["leading text", "drop ; urssaf:2027-02"],
    ["an empty string", ""],
  ])("refuses %s", (_case, raw) => {
    expect(parsePeriodId(raw)).toBeNull()
  })
})
