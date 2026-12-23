import { describe, expect, it } from "vitest"
import { z } from "zod"

import { isoDayToDate } from "@/lib/date-time"

import { urssafDeclarationInputSchema } from "./urssaf-declaration"

const parse = (overrides: Record<string, string> = {}) =>
  urssafDeclarationInputSchema.safeParse({
    declaredOn: "",
    debitedOn: "",
    dueOn: "",
    notes: "",
    ...overrides,
  })

describe("urssafDeclarationInputSchema", () => {
  it.each([
    ["before the declaration", { declaredOn: "2027-03-20", debitedOn: "2027-03-19" }],
    ["without a declaration", { debitedOn: "2027-03-31" }],
  ])("refuses a debit %s", (_case, dates) => {
    const result = parse(dates)

    expect(result.success).toBe(false)
    expect(result.error && Object.keys(z.flattenError(result.error).fieldErrors)).toEqual([
      "debitedOn",
    ])
  })

  it("accepts a debit on the declaration day and clears the empty fields", () => {
    const result = parse({ declaredOn: "2027-03-20", debitedOn: "2027-03-20" })

    expect(result.data).toEqual({
      declaredOn: isoDayToDate("2027-03-20"),
      debitedOn: isoDayToDate("2027-03-20"),
      dueOn: null,
      notes: null,
    })
  })
})
