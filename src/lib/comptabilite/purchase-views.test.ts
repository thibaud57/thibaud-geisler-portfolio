import { describe, expect, it } from "vitest"

import { adminPurchase } from "@/testing/comptabilite"

import {
  missingInvoicesAlert,
  purchaseGroupMeta,
  purchaseIndicators,
  purchaseVatPeriodHelp,
} from "./purchase-views"

const missing = (id: string, label: string, awaitedCents: number) =>
  adminPurchase({ id, label, awaitedCents, recoverableCents: 0, status: "SANS_FACTURE" })

describe("purchaseIndicators", () => {
  it("sums the indicators of the year", () => {
    const purchases = [
      adminPurchase({ id: "recovered", status: "RECUPEREE" }),
      adminPurchase({ id: "pending", htCents: 30_000, recoverableCents: 6_000 }),
      adminPurchase({
        id: "last-year-recovered",
        status: "RECUPEREE",
        issuedOn: new Date("2026-11-03"),
      }),
      adminPurchase({
        id: "last-year-pending",
        recoverableCents: 1_500,
        issuedOn: new Date("2026-12-18"),
      }),
    ]

    const indicators = purchaseIndicators(purchases, 2027)

    expect(indicators).toEqual({
      htCents: 130_000,
      recoveredCents: 20_000,
      toRecoverCents: 7_500,
    })
  })
})

describe("missingInvoicesAlert", () => {
  it.each([
    { case: "no missing invoice", purchases: [adminPurchase({ id: "screen" })], alert: null },
    {
      case: "one missing invoice",
      purchases: [adminPurchase({ id: "screen" }), missing("webcam", "Webcam", 1_500)],
      alert: {
        title: "1 facture manquante",
        description: "Ajoutez-la pour récupérer 15,00\u00a0€ de TVA : Webcam.",
      },
    },
    {
      case: "two missing invoices",
      purchases: [missing("webcam", "Webcam", 1_500), missing("keyboard", "Clavier", 1_880)],
      alert: {
        title: "2 factures manquantes",
        description: "Ajoutez-les pour récupérer 33,80\u00a0€ de TVA : Webcam, Clavier.",
      },
    },
    {
      case: "a missing invoice with nothing to recover",
      purchases: [missing("hotel", "Hôtel de Berlin", 0)],
      alert: {
        title: "1 facture manquante",
        description: "Ajoutez-la pour déclarer sa TVA : Hôtel de Berlin.",
      },
    },
  ])("words the alert for $case", ({ purchases, alert }) => {
    const result = missingInvoicesAlert(purchases)

    expect(result).toEqual(alert)
  })
})

describe("purchaseGroupMeta", () => {
  it("words the meta of a year", () => {
    const purchases = [
      adminPurchase({ id: "screen", htCents: 100_000, recoverableCents: 20_000 }),
      adminPurchase({ id: "phone", htCents: 20_000, recoverableCents: 2_400 }),
      adminPurchase({ id: "train", htCents: 4_764, recoverableCents: 0 }),
      adminPurchase({ id: "keyboard", htCents: 8_400, recoverableCents: 360 }),
    ]

    const meta = purchaseGroupMeta(purchases)

    expect(meta).toBe("4 achats · 1\u202f331,64\u00a0€ HT · 227,60\u00a0€ récupérables")
  })
})

describe("purchaseVatPeriodHelp", () => {
  const vatPeriod = { id: "vat:CA3_MENSUELLE:2027-01-01", label: "Janvier 2027" } as const

  it.each([
    { state: "open", attached: false, vatPeriod, help: "TVA à déclarer : Janvier 2027" },
    { state: "declared", attached: true, vatPeriod, help: "TVA déclarée : Janvier 2027" },
    { state: "missing", attached: false, vatPeriod: null, help: undefined },
  ])("words the help when the period is $state", ({ attached, vatPeriod, help }) => {
    const purchase = adminPurchase({ id: "screen", attached, vatPeriod })

    const result = purchaseVatPeriodHelp(purchase)

    expect(result).toBe(help)
  })
})
