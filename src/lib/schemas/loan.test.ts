import { describe, expect, it } from "vitest"
import { z } from "zod"

import { loanFormSchema, loanPhaseSchema, type LoanFormInput, type LoanPhaseInput } from "./loan"

const loanFields = (overrides: Partial<Record<keyof LoanFormInput, string>> = {}) => ({
  name: "Prêt auto",
  kind: "CONSOMMATION",
  direction: "EMPRUNTE",
  companyId: "company-1",
  counterpartyName: "",
  capitalCents: "9000",
  startedOn: "2025-03-10",
  balanceCents: "3000",
  balanceOn: "2027-03-10",
  paymentCents: "250",
  insuranceCents: "",
  rateBp: "0",
  chargeDay: "10",
  notes: "",
  ...overrides,
})

const phaseFields = (overrides: Partial<Record<keyof LoanPhaseInput, string>> = {}) => ({
  nature: "AMORTISSEMENT",
  startsOn: "2027-04-01",
  endsOn: "2027-09-30",
  rateBp: "0",
  paymentCents: "250",
  insuranceCents: "",
  ...overrides,
})

function errorsOf(schema: z.ZodType, input: object) {
  const result = schema.safeParse(input)
  return result.success ? {} : z.flattenError(result.error).fieldErrors
}

describe("loanFormSchema", () => {
  it.each([
    ["CONSOMMATION", "companyId"],
    ["IMMOBILIER", "companyId"],
    ["ENTRE_PROCHES", "counterpartyName"],
  ])("asks a company for a bank loan and a name between relatives (%s)", (kind, field) => {
    const input = loanFields({ kind, companyId: "", counterpartyName: "   " })

    const errors = errorsOf(loanFormSchema, input)

    expect(Object.keys(errors)).toEqual([field])
  })

  it("asks the lender along with the other refused fields", () => {
    const input = loanFields({ capitalCents: "", companyId: "" })

    const errors = errorsOf(loanFormSchema, input)

    expect(Object.keys(errors)).toEqual(["capitalCents", "companyId"])
  })

  it("converts a comma rate to basis points", () => {
    const input = loanFields({ rateBp: "3,9" })

    const parsed = loanFormSchema.parse(input)

    expect(parsed).toMatchObject({ rateBp: 390, insuranceCents: 0, capitalCents: 900000 })
  })

  it("accepts a zero payment and a zero balance but not a zero capital", () => {
    const input = loanFields({ paymentCents: "0", balanceCents: "0", capitalCents: "0" })

    const errors = errorsOf(loanFormSchema, input)

    expect(Object.keys(errors)).toEqual(["capitalCents"])
  })

  it("asks a rate for the loan itself", () => {
    const input = loanFields({ rateBp: "" })

    const errors = errorsOf(loanFormSchema, input)

    expect(Object.keys(errors)).toEqual(["rateBp"])
  })

  it.each(["", "0", "32"])("rejects a charge day out of range (%j)", (chargeDay) => {
    const input = loanFields({ chargeDay })

    const errors = errorsOf(loanFormSchema, input)

    expect(Object.keys(errors)).toEqual(["chargeDay"])
  })
})

describe("loanPhaseSchema", () => {
  it("rejects a phase that ends before it starts", () => {
    const input = phaseFields({ endsOn: "2027-03-31" })

    const errors = errorsOf(loanPhaseSchema, input)

    expect(Object.keys(errors)).toEqual(["endsOn"])
  })

  it("rejects a payment on a suspension", () => {
    const input = phaseFields({ nature: "SUSPENSION" })

    const errors = errorsOf(loanPhaseSchema, input)

    expect(Object.keys(errors)).toEqual(["paymentCents"])
  })

  it("reads the disabled payment of a suspension as zero", () => {
    const input = phaseFields({ nature: "SUSPENSION", paymentCents: "" })

    const parsed = loanPhaseSchema.parse(input)

    expect(parsed.paymentCents).toBe(0)
  })

  it("reads the empty rate of a suspension as zero", () => {
    const input = phaseFields({ nature: "SUSPENSION", paymentCents: "", rateBp: "" })

    const parsed = loanPhaseSchema.parse(input)

    expect(parsed.rateBp).toBe(0)
  })

  it.each(["AMORTISSEMENT", "DIFFERE"])("asks a rate outside a suspension (%s)", (nature) => {
    const input = phaseFields({ nature, rateBp: "" })

    const errors = errorsOf(loanPhaseSchema, input)

    expect(Object.keys(errors)).toEqual(["rateBp"])
  })

  it("asks a payment outside a suspension", () => {
    const input = phaseFields({ paymentCents: "" })

    const errors = errorsOf(loanPhaseSchema, input)

    expect(Object.keys(errors)).toEqual(["paymentCents"])
  })
})
