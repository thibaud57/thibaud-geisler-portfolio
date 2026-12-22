import { describe, expect, it } from "vitest"

import type { AdminInvoice, AdminReportToInvoice } from "@/server/queries/comptabilite"

import { hundredths, initialValue, quantityOf } from "./invoice-form"

const buildInvoice = () =>
  ({
    issuedOn: new Date("2027-02-01T00:00:00.000Z"),
    paidOn: null,
    unit: "JOUR",
    quantity: 12.5,
    dailyRate: 600,
  }) as AdminInvoice

const buildReport = () => ({ workedDays: 19, dailyRate: 550 }) as AdminReportToInvoice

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

describe("hundredths", () => {
  it.each([
    { stored: 2000, shown: "20" },
    { stored: 550, shown: "5.5" },
    { stored: 123_456, shown: "1234.56" },
    { stored: 0, shown: "0" },
    { stored: null, shown: "" },
  ])("shows the stored $stored as '$shown'", ({ stored, shown }) => {
    const result = hundredths(stored)

    expect(result).toBe(shown)
  })
})
