import { describe, expect, it } from "vitest"
import { z } from "zod"

import { vatDeclarationInputSchema } from "./vat-declaration"

const parse = (overrides: Record<string, string> = {}) =>
  vatDeclarationInputSchema.safeParse({
    declaredOn: "",
    debitedOn: "",
    dueOn: "",
    otherDeductibleCents: "",
    depositCents: "",
    notes: "",
    ...overrides,
  })

describe("vatDeclarationInputSchema", () => {
  it("refuses a debit before the declaration", () => {
    const result = parse({ declaredOn: "2027-02-20", debitedOn: "2027-02-19" })

    expect(result.error && z.flattenError(result.error).fieldErrors).toEqual({
      debitedOn: ["Le prélèvement ne peut pas précéder la déclaration"],
    })
  })

  it("converts deductible and deposit amounts to cents", () => {
    expect(parse({ otherDeductibleCents: "200", depositCents: "1000,50" }).data).toMatchObject({
      otherDeductibleCents: 20000,
      depositCents: 100050,
    })
    expect(parse().data).toMatchObject({ otherDeductibleCents: null, depositCents: null })
  })

  it("accepts a zero deductible, never a zero deposit", () => {
    expect(parse({ otherDeductibleCents: "0" }).data?.otherDeductibleCents).toBe(0)
    expect(parse({ depositCents: "0" }).success).toBe(false)
  })
})
