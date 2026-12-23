import { describe, expect, it } from "vitest"

import { invoiceCreateSchema, invoiceUpdateSchema } from "./invoice"

const validInput = {
  activityReportId: "report-1",
  number: "F202701-1",
  issuedOn: "2027-01-31",
  paidOn: "",
  unit: "JOUR",
  quantity: "",
  dailyRate: "",
  vatRateBp: "20",
  vatBaseCents: "",
  notes: "",
}

const paths = (result: { error?: { issues: readonly { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => issue.path)

describe("invoiceCreateSchema", () => {
  it.each([
    ["36,25", 36.25],
    ["36.25", 36.25],
    ["8,2", 8.2],
  ])("parses the quantity %s in hundredths", (quantity, expected) => {
    const result = invoiceCreateSchema.parse({ ...validInput, quantity })

    expect(result.quantity).toBe(expected)
  })

  it.each(["19.555", "0", "-1", "0x10", "1e2"])("refuses the quantity %s", (quantity) => {
    const result = invoiceCreateSchema.safeParse({ ...validInput, quantity })

    expect(paths(result)).toEqual([["quantity"]])
  })

  it("leaves an empty quantity and daily rate to the domain defaults", () => {
    const result = invoiceCreateSchema.parse(validInput)

    expect(result.quantity).toBeUndefined()
    expect(result.dailyRate).toBeUndefined()
  })

  it("keeps the daily rate an integer", () => {
    const accepted = invoiceCreateSchema.parse({ ...validInput, dailyRate: "600" })
    const rejected = invoiceCreateSchema.safeParse({ ...validInput, dailyRate: "600,5" })

    expect(accepted.dailyRate).toBe(600)
    expect(paths(rejected)).toEqual([["dailyRate"]])
  })

  it.each([undefined, ""])("counts in days when the unit is '%s'", (unit) => {
    const result = invoiceCreateSchema.parse({ ...validInput, unit })

    expect(result.unit).toBe("JOUR")
  })

  it.each([
    ["20", 2000],
    ["5,5", 550],
    ["0", 0],
    ["", null],
  ])("converts the VAT percentage '%s' to basis points", (vatRateBp, expected) => {
    const result = invoiceCreateSchema.parse({ ...validInput, vatRateBp })

    expect(result.vatRateBp).toBe(expected)
  })

  it("refuses a VAT rate above 100 percent", () => {
    const result = invoiceCreateSchema.safeParse({ ...validInput, vatRateBp: "100,01" })

    expect(paths(result)).toEqual([["vatRateBp"]])
  })

  it.each(["", "0"])("refuses a taxable base with the VAT rate '%s'", (vatRateBp) => {
    const result = invoiceCreateSchema.safeParse({
      ...validInput,
      vatRateBp,
      vatBaseCents: "5000",
    })

    expect(paths(result)).toEqual([["vatBaseCents"]])
  })

  it("converts a taxable base to cents", () => {
    const result = invoiceCreateSchema.parse({ ...validInput, vatBaseCents: "5000,5" })

    expect(result.vatBaseCents).toBe(500050)
  })

  it.each(["0", "-5", "21474836,48"])("refuses the taxable base %s", (vatBaseCents) => {
    const result = invoiceCreateSchema.safeParse({ ...validInput, vatBaseCents })

    expect(paths(result)).toEqual([["vatBaseCents"]])
  })

  it("refuses a payment date before the issue date", () => {
    const result = invoiceCreateSchema.safeParse({ ...validInput, paidOn: "2027-01-30" })

    expect(paths(result)).toEqual([["paidOn"]])
  })
})

describe("invoiceUpdateSchema", () => {
  it("adds no key to an empty patch", () => {
    const result = invoiceUpdateSchema.parse({})

    expect(result).toStrictEqual({})
  })

  it("clears the erasable fields left empty", () => {
    const result = invoiceUpdateSchema.parse({
      paidOn: "",
      vatRateBp: "",
      vatBaseCents: "",
      notes: "",
    })

    expect(result).toStrictEqual({
      paidOn: null,
      vatRateBp: null,
      vatBaseCents: null,
      notes: null,
    })
  })

  it.each(["quantity", "dailyRate"])("refuses to clear the %s", (field) => {
    const result = invoiceUpdateSchema.safeParse({ [field]: "" })

    expect(paths(result)).toEqual([[field]])
  })

  it("accepts a new quantity and daily rate", () => {
    const result = invoiceUpdateSchema.parse({ quantity: "8,2", dailyRate: "600" })

    expect(result).toStrictEqual({ quantity: 8.2, dailyRate: 600 })
  })

  it("refuses a payment date before the issue date of the same patch", () => {
    const result = invoiceUpdateSchema.safeParse({ issuedOn: "2027-01-31", paidOn: "2027-01-30" })

    expect(paths(result)).toEqual([["paidOn"]])
  })

  it("refuses a taxable base sent with a cleared VAT rate", () => {
    const result = invoiceUpdateSchema.safeParse({ vatRateBp: "", vatBaseCents: "5000" })

    expect(paths(result)).toEqual([["vatBaseCents"]])
  })

  it("leaves a taxable base sent alone to the domain", () => {
    const result = invoiceUpdateSchema.safeParse({ vatBaseCents: "5000" })

    expect(result.success).toBe(true)
  })
})
