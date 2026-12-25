import { describe, expect, it } from "vitest"

import { purchaseLine } from "@/testing/comptabilite"

import {
  awaitedVatCents,
  isPurchaseLiable,
  purchaseStatus,
  purchaseTtcCents,
  purchaseVatCents,
  recoverableVatCents,
  selfAssessedVatCents,
  vatDayOf,
} from "./purchases"

const LIABLE_SINCE = new Date("2027-01-01")

describe("purchase amounts", () => {
  it.each([
    {
      kind: "a billed purchase",
      line: { vatKind: "FACTUREE", htCents: 100_000, vatCents: 20_000 },
      expected: { vat: 20_000, ttc: 120_000, recoverable: 20_000 },
    },
    {
      kind: "a self-assessed purchase",
      line: { vatKind: "AUTOLIQUIDEE", htCents: 10_800, vatCents: null },
      expected: { vat: 2_160, ttc: 10_800, recoverable: 2_160 },
    },
    {
      kind: "a purchase without VAT",
      line: { vatKind: "SANS_TVA", htCents: 36_000, vatCents: null },
      expected: { vat: 0, ttc: 36_000, recoverable: 0 },
    },
  ] as const)("computes VAT, total and recoverable VAT of $kind", ({ line, expected }) => {
    const purchase = purchaseLine(line)

    const amounts = {
      vat: purchaseVatCents(purchase),
      ttc: purchaseTtcCents(purchase),
      recoverable: recoverableVatCents(purchase),
    }

    expect(amounts).toEqual(expected)
  })
})

describe("recoverableVatCents", () => {
  it.each([
    { purchase: "a mixed use", line: { vatCents: 14_000, professionalShare: 60 }, expected: 8_400 },
    {
      purchase: "a share that does not fall on a cent",
      line: { vatCents: 1_001, professionalShare: 33 },
      expected: 330,
    },
    {
      purchase: "a use of exactly 10 % for the business",
      line: { vatCents: 14_000, professionalShare: 10 },
      expected: 1_400,
    },
    { purchase: "fuel", line: { category: "CARBURANT", vatCents: 1_000 }, expected: 800 },
    {
      purchase: "fuel of a mixed use",
      line: { category: "CARBURANT", vatCents: 1_000, professionalShare: 50 },
      expected: 400,
    },
    { purchase: "a passenger transport", line: { category: "TRANSPORT" }, expected: 0 },
    { purchase: "a hotel", line: { category: "HOTEL" }, expected: 0 },
    { purchase: "a passenger car", line: { category: "VEHICULE" }, expected: 0 },
    { purchase: "a gift", line: { category: "CADEAU" }, expected: 0 },
    { purchase: "a professional share of 9 %", line: { professionalShare: 9 }, expected: 0 },
    { purchase: "a purchase without its file", line: { hasFile: false }, expected: 0 },
  ] as const)("gives the recoverable VAT of $purchase", ({ line, expected }) => {
    const purchase = purchaseLine(line)

    const recovered = recoverableVatCents(purchase)

    expect(recovered).toBe(expected)
  })
})

describe("selfAssessedVatCents", () => {
  it.each([
    { purchase: "a mixed purchase", category: "MATERIEL", recoverable: 1_000 },
    { purchase: "an excluded purchase", category: "TRANSPORT", recoverable: 0 },
  ] as const)(
    "owes the whole self-assessed VAT of $purchase",
    ({ category, recoverable: expectedRecoverable }) => {
      const purchase = purchaseLine({
        category,
        vatKind: "AUTOLIQUIDEE",
        htCents: 10_000,
        vatCents: null,
        professionalShare: 50,
      })

      const amounts = {
        due: selfAssessedVatCents(purchase),
        recoverable: recoverableVatCents(purchase),
      }

      expect(amounts).toEqual({ due: 2_000, recoverable: expectedRecoverable })
    },
  )

  it.each([
    {
      purchase: "a self-assessed purchase without its file",
      line: { vatKind: "AUTOLIQUIDEE", vatCents: null, hasFile: false },
    },
    { purchase: "a billed purchase", line: {} },
  ] as const)("owes nothing on $purchase", ({ line }) => {
    const purchase = purchaseLine(line)

    const due = selfAssessedVatCents(purchase)

    expect(due).toBe(0)
  })
})

describe("awaitedVatCents", () => {
  it.each([
    { purchase: "a purchase without its file", line: { hasFile: false }, expected: 20_000 },
    { purchase: "a purchase with its file", line: {}, expected: 0 },
  ] as const)("gives the awaited VAT of $purchase", ({ line, expected }) => {
    const purchase = purchaseLine(line)

    const awaited = awaitedVatCents(purchase)

    expect(awaited).toBe(expected)
  })
})

describe("isPurchaseLiable", () => {
  it.each([
    {
      purchase: "a purchase issued on the liability date",
      issuedOn: LIABLE_SINCE,
      vatLiableSince: LIABLE_SINCE,
      expected: true,
    },
    {
      purchase: "a purchase issued before the liability date",
      issuedOn: new Date("2026-12-31"),
      vatLiableSince: LIABLE_SINCE,
      expected: false,
    },
    {
      purchase: "a purchase under the VAT exemption",
      issuedOn: new Date("2026-12-31"),
      vatLiableSince: null,
      expected: false,
    },
  ])("tells the liability of $purchase", ({ issuedOn, vatLiableSince, expected }) => {
    const purchase = purchaseLine({ issuedOn })

    const liable = isPurchaseLiable(purchase, vatLiableSince)

    expect(liable).toBe(expected)
  })
})

describe("purchaseStatus", () => {
  const free = { vatLiableSince: LIABLE_SINCE, attached: false }
  const attached = { vatLiableSince: LIABLE_SINCE, attached: true }
  const selfAssessed = { vatKind: "AUTOLIQUIDEE", vatCents: null } as const
  const before = { issuedOn: new Date("2026-12-31") }

  it.each([
    {
      purchase: "a self-assessed transport without its file",
      line: { ...selfAssessed, category: "TRANSPORT", hasFile: false },
      context: free,
      expected: "SANS_FACTURE",
    },
    {
      purchase: "a billed transport without its file",
      line: { category: "TRANSPORT", hasFile: false },
      context: free,
      expected: "NON_RECUPERABLE",
    },
    {
      purchase: "an attached purchase under the VAT exemption",
      line: {},
      context: { vatLiableSince: null, attached: true },
      expected: "RECUPEREE",
    },
    {
      purchase: "an attached purchase issued before the liability date",
      line: before,
      context: attached,
      expected: "RECUPEREE",
    },
    {
      purchase: "an attached billed purchase without its file",
      line: { hasFile: false },
      context: attached,
      expected: "RECUPEREE",
    },
    {
      purchase: "an attached purchase turned into a hotel",
      line: { category: "HOTEL" },
      context: attached,
      expected: "NON_RECUPERABLE",
    },
    {
      purchase: "a free purchase issued before the liability date",
      line: before,
      context: free,
      expected: "NON_RECUPERABLE",
    },
    {
      purchase: "a self-assessed one without its file issued before the liability date",
      line: { ...before, ...selfAssessed, hasFile: false },
      context: free,
      expected: "NON_RECUPERABLE",
    },
    {
      purchase: "a free purchase without its file",
      line: { hasFile: false },
      context: free,
      expected: "SANS_FACTURE",
    },
    {
      purchase: "a free purchase with its file",
      line: {},
      context: free,
      expected: "A_RECUPERER",
    },
    {
      purchase: "a billed purchase with 0 € of VAT",
      line: { vatCents: 0 },
      context: free,
      expected: "NON_RECUPERABLE",
    },
  ] as const)("gives $purchase its status", ({ line, context, expected }) => {
    const purchase = purchaseLine(line)

    const status = purchaseStatus(purchase, context)

    expect(status).toBe(expected)
  })
})

describe("vatDayOf", () => {
  it.each([
    { purchase: "a paid purchase by its payment", line: {}, expected: new Date("2027-01-15") },
    { purchase: "an unpaid purchase by no day", line: { paidOn: null }, expected: null },
    {
      purchase: "a self-assessed purchase by its issue",
      line: { vatKind: "AUTOLIQUIDEE", vatCents: null },
      expected: new Date("2027-01-12"),
    },
  ] as const)("dates the VAT of $purchase", ({ line, expected }) => {
    const purchase = purchaseLine(line)

    const day = vatDayOf(purchase)

    expect(day).toEqual(expected)
  })
})
