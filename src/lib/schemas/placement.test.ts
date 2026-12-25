import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { errorsOf } from "@/testing/schemas"

import {
  placementSchema,
  statementSchema,
  type PlacementInput,
  type StatementInput,
} from "./placement"

const placementFields = (overrides: Partial<Record<keyof PlacementInput, string>> = {}) => ({
  name: "ETF Monde",
  companyId: "company-1",
  category: "ACTIONS",
  vehicle: "PEA",
  monthlyPaymentCents: "300",
  paymentDay: "15",
  targetShare: "65",
  status: "EN_COURS",
  notes: "",
  ...overrides,
})

const statementFields = (overrides: Partial<Record<keyof StatementInput, string>> = {}) => ({
  placementId: "placement-1",
  valueCents: "19800",
  on: "2027-03-10",
  paidInCents: "600",
  ...overrides,
})

describe("placementSchema", () => {
  it.each(["0", "101", "6,5"])("rejects a target out of range (%s)", (targetShare) => {
    const input = placementFields({ targetShare })

    const errors = errorsOf(placementSchema, input)

    expect(Object.keys(errors)).toEqual(["targetShare"])
  })

  it.each(["ACTIONS", "OR", "CRYPTO"])("asks an invested placement its target (%s)", (category) => {
    const input = placementFields({ category, targetShare: "" })

    const errors = errorsOf(placementSchema, input)

    expect(errors).toEqual({ targetShare: ["Indiquez la cible de ce placement."] })
  })

  it.each(["EPARGNE", "RETRAITE"])("refuses a target to %s", (category) => {
    const input = placementFields({ category })

    const errors = errorsOf(placementSchema, input)

    expect(errors).toEqual({ targetShare: ["L'épargne et la retraite n'ont pas de cible."] })
  })

  it("asks the target along with the other refused fields", () => {
    const input = placementFields({ name: " ", targetShare: "" })

    const errors = errorsOf(placementSchema, input)

    expect(Object.keys(errors)).toEqual(["name", "targetShare"])
  })

  it("asks a payment day with a monthly payment", () => {
    const input = placementFields({ paymentDay: "" })

    const errors = errorsOf(placementSchema, input)

    expect(errors).toEqual({ paymentDay: ["Indiquez le jour du versement."] })
  })

  it("asks the payment day along with the other refused fields", () => {
    const input = placementFields({ name: " ", paymentDay: "" })

    const errors = errorsOf(placementSchema, input)

    expect(Object.keys(errors)).toEqual(["name", "paymentDay"])
  })

  it("accepts a payment day without a monthly payment", () => {
    const input = placementFields({
      category: "EPARGNE",
      monthlyPaymentCents: "",
      targetShare: "",
    })

    const result = placementSchema.parse(input)

    expect(result).toMatchObject({ monthlyPaymentCents: 0, paymentDay: 15, targetShare: null })
  })
})

describe("statementSchema", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2027-03-15T10:00:00Z"))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("rejects a statement in the future", () => {
    const input = statementFields({ on: "2027-03-16" })

    const errors = errorsOf(statementSchema, input)

    expect(errors).toEqual({ on: ["Un relevé ne peut pas être daté dans le futur."] })
  })

  it("accepts a statement of the day without a paid-in amount", () => {
    const input = statementFields({ on: "2027-03-15", paidInCents: "" })

    const result = statementSchema.parse(input)

    expect(result).toMatchObject({ on: new Date("2027-03-15"), paidInCents: null })
  })

  it("accepts a negative paid-in amount", () => {
    const input = statementFields({ paidInCents: "-250,50" })

    const result = statementSchema.parse(input)

    expect(result.paidInCents).toBe(-25050)
  })
})
