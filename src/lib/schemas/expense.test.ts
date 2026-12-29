import { describe, expect, it } from "vitest"

import { expenseSchema } from "./expense"

const validInput = {
  name: "Hébergement web",
  companyId: "",
  usage: "PRO",
  category: "LOGICIEL",
  frequency: "MENSUEL",
  amountCents: "108",
  firstChargeOn: "2026-09-01",
  endsOn: "",
  notes: "",
}

describe("expenseSchema", () => {
  it("converts a comma amount to cents", () => {
    const result = expenseSchema.parse({ ...validInput, amountCents: "14,40" })

    expect(result.amountCents).toBe(1440)
  })

  it.each([
    { title: "rejects a zero amount", overrides: { amountCents: "0" }, field: "amountCents" },
    {
      title: "rejects an end before the first charge",
      overrides: { endsOn: "2026-08-31" },
      field: "endsOn",
    },
  ])("$title", ({ overrides, field }) => {
    const result = expenseSchema.safeParse({ ...validInput, ...overrides })

    expect(result.error?.issues.map(({ path }) => path)).toEqual([[field]])
  })
})
