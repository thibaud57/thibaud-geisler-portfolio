import { describe, expect, it } from "vitest"

import { accountingRateInputSchema } from "./accounting-rate"

const validInput = {
  validFrom: "2027-01-01",
  contributionRateBp: "25,8",
  withAcre: "false",
  taxProvisionRateBp: "13",
}

describe("accountingRateInputSchema", () => {
  it("converts both rates to basis points", () => {
    const result = accountingRateInputSchema.parse(validInput)

    expect(result).toMatchObject({ contributionRateBp: 2580, taxProvisionRateBp: 1300 })
  })

  it.each(["", "100,01", "12,345", "-1", "1e2"])("refuses the rate '%s'", (contributionRateBp) => {
    const result = accountingRateInputSchema.safeParse({ ...validInput, contributionRateBp })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["contributionRateBp"]])
  })

  it.each([
    ["true", true],
    ["false", false],
  ])("reads the ACRE flag %s", (withAcre, expected) => {
    const result = accountingRateInputSchema.parse({ ...validInput, withAcre })

    expect(result.withAcre).toBe(expected)
  })

  it("requires the start date", () => {
    const result = accountingRateInputSchema.safeParse({ ...validInput, validFrom: "" })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["validFrom"]])
  })
})
