import { describe, expect, it } from "vitest"

import { accountingRateInputSchema } from "./accounting-rate"

const validInput = {
  validFrom: "2027-01-01",
  contributionRateBp: "25,8",
  withAcre: "false",
  taxProvisionRateBp: "13",
  microCeilingCents: "83600",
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

  it.each([
    ["83600", 8_360_000],
    ["", null],
  ])("reads the micro ceiling '%s' in whole euros as cents", (microCeilingCents, expected) => {
    const result = accountingRateInputSchema.parse({ ...validInput, microCeilingCents })

    expect(result.microCeilingCents).toBe(expected)
  })

  it.each(["0", "-1", "83600,5", "21474837"])("refuses the micro ceiling '%s'", (typed) => {
    const result = accountingRateInputSchema.safeParse({
      ...validInput,
      microCeilingCents: typed,
    })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["microCeilingCents"]])
  })

  it("requires the start date", () => {
    const result = accountingRateInputSchema.safeParse({ ...validInput, validFrom: "" })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["validFrom"]])
  })
})
