import { describe, expect, it } from "vitest"

import {
  checkInvoiceNumber,
  invoiceDefaultsFor,
  invoiceDueOn,
  invoiceStatus,
  invoiceTotals,
  missingInvoiceRanks,
} from "./invoices"

const ISSUED_ON = new Date("2027-01-31T00:00:00Z")

describe("invoiceDueOn", () => {
  it("sets the due date thirty days after issue", () => {
    expect(invoiceDueOn(ISSUED_ON)).toEqual(new Date("2027-03-02T00:00:00Z"))
  })
})

describe("invoiceStatus", () => {
  it.each([
    { paidOn: "2027-02-15", today: "2027-03-03", expected: "PAYEE" },
    { paidOn: null, today: "2027-03-02", expected: "EN_ATTENTE" },
    { paidOn: null, today: "2027-03-03", expected: "EN_RETARD" },
  ])("returns $expected when paid on $paidOn and read on $today", ({ paidOn, today, expected }) => {
    const invoice = { issuedOn: ISSUED_ON, paidOn: paidOn === null ? null : new Date(paidOn) }

    expect(invoiceStatus(invoice, new Date(today))).toBe(expected)
  })
})

describe("checkInvoiceNumber", () => {
  it.each([
    { number: "F202701-1", expected: { ok: true, rank: 1 } },
    { number: "F202702-2", expected: { ok: false, code: "number_month_mismatch" } },
    { number: "INV-2", expected: { ok: false, code: "number_invalid" } },
    { number: "F202701-0", expected: { ok: false, code: "number_invalid" } },
    { number: "F202701-", expected: { ok: false, code: "number_invalid" } },
    { number: "F202701-9999", expected: { ok: true, rank: 9999 } },
    { number: "F202701-10000", expected: { ok: false, code: "number_invalid" } },
  ])("checks $number against the month of issue", ({ number, expected }) => {
    expect(checkInvoiceNumber(number, ISSUED_ON)).toEqual(expected)
  })
})

describe("missingInvoiceRanks", () => {
  it("lists missing ranks up to the highest one", () => {
    expect(missingInvoiceRanks([1, 2, 4])).toEqual([3])
    expect(missingInvoiceRanks([2, 1, 3])).toEqual([])
    expect(missingInvoiceRanks([])).toEqual([])
  })
})

describe("invoiceTotals", () => {
  it("totals billed, collected and pending amounts", () => {
    const invoices = [
      { paidOn: new Date("2027-02-15T00:00:00Z"), htCents: 1170000, ttcCents: 1404000 },
      { paidOn: null, htCents: 259273, ttcCents: null },
    ]

    expect(invoiceTotals(invoices)).toEqual({
      billed: { htCents: 1429273, ttcCents: 1663273 },
      collected: { htCents: 1170000, ttcCents: 1404000 },
      pending: { htCents: 259273, ttcCents: 259273 },
    })
  })
})

describe("invoiceDefaultsFor", () => {
  it("defaults an invoice to the report days and the phase rate", () => {
    expect(invoiceDefaultsFor({ workedDays: 19.5 }, { dailyRate: 600 })).toEqual({
      unit: "JOUR",
      quantity: 19.5,
      dailyRate: 600,
    })
  })
})
