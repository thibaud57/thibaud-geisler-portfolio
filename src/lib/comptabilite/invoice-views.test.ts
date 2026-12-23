import { describe, expect, it } from "vitest"

import { opportunityIdSchema } from "@/lib/ids"
import type { AdminInvoice, AdminReportToInvoice, BillingData } from "@/server/queries/comptabilite"
import {
  adminInvoice as invoice,
  adminReport as report,
  CLIENT,
  month,
} from "@/testing/comptabilite"

import {
  invoiceGroupMeta,
  invoiceRowsForView,
  invoiceRowTotals,
  invoiceSections,
  missingRanksMessage,
  rowStatus,
} from "./invoice-views"

function billingData(
  invoices: AdminInvoice[],
  reportsToInvoice: AdminReportToInvoice[] = [],
): BillingData {
  return {
    invoices,
    missingRanks: [],
    reportsToInvoice,
    ongoingOpportunityIds: new Set([opportunityIdSchema.parse("ongoing")]),
    today: month("2027-04"),
    vatLiable: false,
    publisherCompanyId: null,
    formContext: { reports: [], defaultVatRateBp: null },
  }
}

describe("invoiceRowsForView", () => {
  it("keeps ongoing missions and their reports to invoice in the active clients view", () => {
    const data = billingData(
      [invoice({ id: "running" }), invoice({ id: "finished", mission: "ended" })],
      [report("running-report"), report("finished-report", "ended")],
    )

    const rows = invoiceRowsForView(data, "clients-actifs")

    expect(rows.map(({ id }) => id)).toEqual(["running-report", "finished-report", "running"])
  })

  it("keeps only unpaid invoices, oldest month first, in the pending view", () => {
    const data = billingData(
      [
        invoice({ id: "march", month: month("2027-03"), rank: 1 }),
        invoice({ id: "january-unreadable", rank: null }),
        invoice({ id: "january-second", rank: 3, status: "EN_RETARD" }),
        invoice({ id: "january-first", rank: 2 }),
        invoice({ id: "paid", status: "PAYEE" }),
      ],
      [report("to-issue")],
    )

    const rows = invoiceRowsForView(data, "en-attente")

    expect(rows.map(({ id }) => id)).toEqual([
      "january-first",
      "january-second",
      "january-unreadable",
      "march",
    ])
  })

  it.each(["annee", "all"] as const)(
    "lists every invoice, without reports to invoice, in the %s view",
    (view) => {
      const data = billingData(
        [
          invoice({ id: "running", rank: 2 }),
          invoice({ id: "finished", mission: "ended", status: "PAYEE" }),
        ],
        [report("to-issue")],
      )

      const rows = invoiceRowsForView(data, view)

      expect(rows.map(({ id }) => id)).toEqual(["running", "finished"])
    },
  )

  it.each(["clients-actifs", "annee", "all"] as const)(
    "sorts invoices by descending rank in the %s view",
    (view) => {
      const data = billingData([
        invoice({ id: "second", rank: 2 }),
        invoice({ id: "unreadable", rank: null }),
        invoice({ id: "tenth", rank: 10 }),
      ])

      const rows = invoiceRowsForView(data, view)

      expect(rows.map(({ id }) => id)).toEqual(["tenth", "second", "unreadable"])
    },
  )
})

describe("rowStatus", () => {
  it("reports a to-issue status for a report row", () => {
    const [row] = invoiceRowsForView(billingData([], [report("to-issue")]), "clients-actifs")

    const status = row && rowStatus(row)

    expect(status).toBe("A_ETABLIR")
  })
})

describe("invoiceSections", () => {
  it("orders client groups by name and keeps namesakes apart", () => {
    const data = billingData([
      invoice({ id: "initech", client: { ...CLIENT, id: "initech", name: "Initech" } }),
      invoice({ id: "accented", client: { ...CLIENT, id: "accented", name: "Éditions Acme" } }),
      invoice({ id: "acme" }),
      invoice({ id: "namesake", client: { ...CLIENT, id: "acme-2" } }),
      invoice({ id: "direct", client: null }),
    ])
    const rows = invoiceRowsForView(data, "all")
    const { key, label, compare } = invoiceSections("client", rows)

    const groups = [...new Set(rows.map(key))].sort(compare)

    expect(groups.map(label)).toEqual(["Acme", "Acme", "Éditions Acme", "Globex", "Initech"])
  })

  it("orders year groups from the latest", () => {
    const data = billingData([
      invoice({ id: "older", month: month("2026-12") }),
      invoice({ id: "newer" }),
    ])
    const rows = invoiceRowsForView(data, "annee")
    const { key, compare } = invoiceSections("year", rows)

    const groups = rows.map(key).sort(compare)

    expect(groups).toEqual(["2027", "2026"])
  })
})

describe("invoiceGroupMeta", () => {
  it("counts and sums invoices only", () => {
    const rows = invoiceRowsForView(
      billingData([invoice({ id: "first" }), invoice({ id: "second" })], [report("to-issue")]),
      "clients-actifs",
    )

    const meta = invoiceGroupMeta(rows)

    expect(meta).toMatch(/^2 factures · 12\s000,00\s€ HT$/)
  })

  it("names a group that only holds reports to invoice", () => {
    const rows = invoiceRowsForView(billingData([], [report("to-issue")]), "clients-actifs")

    const meta = invoiceGroupMeta(rows)

    expect(meta).toBe("À établir")
  })
})

describe("invoiceRowTotals", () => {
  it("leaves reports to invoice out and missing rates out of the deductions", () => {
    const computed = invoice({
      id: "computed",
      amounts: {
        htCents: 100_000,
        hourlyRateCents: null,
        vatCents: 20_000,
        ttcCents: 120_000,
        deductions: {
          kind: "computed",
          contributionsCents: 25_800,
          netAfterContributionsCents: 74_200,
          taxProvisionCents: 10_000,
          netCents: 64_200,
        },
      },
    })
    const rows = invoiceRowsForView(
      billingData([computed, invoice({ id: "no-rate" })], [report("to-issue")]),
      "clients-actifs",
    )

    const totals = invoiceRowTotals(rows)

    expect(totals).toEqual({
      htCents: 700_000,
      vatCents: 20_000,
      ttcCents: 720_000,
      contributionsCents: 25_800,
      netAfterContributionsCents: 74_200,
      taxProvisionCents: 10_000,
      netCents: 64_200,
    })
  })
  it("leaves VAT and TTC empty when no invoice carries a VAT rate", () => {
    const rows = invoiceRowsForView(billingData([invoice({ id: "exempt" })]), "all")

    const totals = invoiceRowTotals(rows)

    expect(totals).toMatchObject({ htCents: 600_000, vatCents: null, ttcCents: null })
  })

  it("leaves the deductions empty when no invoice has a rate", () => {
    const rows = invoiceRowsForView(billingData([invoice({ id: "no-rate" })]), "all")

    const totals = invoiceRowTotals(rows)

    expect(totals).toMatchObject({
      htCents: 600_000,
      contributionsCents: null,
      netAfterContributionsCents: null,
      taxProvisionCents: null,
      netCents: null,
    })
  })

  it("leaves every column empty when only reports to invoice are listed", () => {
    const rows = invoiceRowsForView(billingData([], [report("to-issue")]), "clients-actifs")

    const totals = invoiceRowTotals(rows)

    expect(totals).toEqual({
      htCents: null,
      vatCents: null,
      ttcCents: null,
      contributionsCents: null,
      netAfterContributionsCents: null,
      taxProvisionCents: null,
      netCents: null,
    })
  })
})

describe("missingRanksMessage", () => {
  it.each([
    { ranks: [3], message: "Facture n° 3 manquante" },
    { ranks: [3, 5, 8], message: "Factures n° 3, 5 et 8 manquantes" },
  ])("names the missing ranks $ranks", ({ ranks, message }) => {
    const result = missingRanksMessage(ranks)

    expect(result).toBe(message)
  })
})
