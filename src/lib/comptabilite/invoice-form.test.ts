import { describe, expect, it } from "vitest"

import { adminInvoice, adminReport } from "@/testing/comptabilite"

import { initialValue, quantityOf } from "./invoice-form"

const buildInvoice = () => adminInvoice({ id: "edited", quantity: 12.5 })

const buildReport = () => ({ ...adminReport("to-issue"), dailyRate: 550 })

describe("quantityOf", () => {
  it.each([
    { unit: "JOUR", quantity: "19" },
    { unit: "HEURE", quantity: "" },
  ] as const)("prefills '$quantity' from the report in $unit on creation", ({ unit, quantity }) => {
    const result = quantityOf(unit, null, buildReport())

    expect(result).toBe(quantity)
  })

  it.each([
    { unit: "JOUR", quantity: "12.5" },
    { unit: "HEURE", quantity: "" },
  ] as const)("gives '$quantity' when editing a day invoice in $unit", ({ unit, quantity }) => {
    const result = quantityOf(unit, buildInvoice(), undefined)

    expect(result).toBe(quantity)
  })
})

describe("initialValue", () => {
  it("prefills the quantity and the daily rate from the report", () => {
    const value = initialValue(null, buildReport())

    expect(value).toMatchObject({ unit: "JOUR", quantity: "19", dailyRate: "550" })
  })
})
