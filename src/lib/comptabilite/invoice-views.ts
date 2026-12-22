import { assertNever } from "@/lib/assert-never"
import { invoiceTotals, type InvoiceRowStatus } from "@/lib/comptabilite/invoices"
import { formatEuroCents } from "@/lib/currency"
import type { ActivityReportId, InvoiceId, OpportunityId } from "@/lib/ids"
import type { AdminInvoice, AdminReportToInvoice, BillingData } from "@/server/queries/comptabilite"

export const INVOICE_VIEWS = ["clients-actifs", "annee", "en-attente", "all"] as const

export type InvoiceView = (typeof INVOICE_VIEWS)[number]

export type InvoiceTableRow =
  | { readonly kind: "invoice"; readonly id: InvoiceId; readonly invoice: AdminInvoice }
  | {
      readonly kind: "to_issue"
      readonly id: ActivityReportId
      readonly report: AdminReportToInvoice
    }

const rowSource = (row: InvoiceTableRow) => (row.kind === "invoice" ? row.invoice : row.report)

export function rowStatus(row: InvoiceTableRow): InvoiceRowStatus {
  return row.kind === "invoice" ? row.invoice.status : "A_ETABLIR"
}

// Nul pour une mission sans client ni intermédiaire : sa ligne reste, sans entreprise à nommer.
export function rowClient(row: InvoiceTableRow) {
  return rowSource(row).client
}

export function rowContractor(row: InvoiceTableRow) {
  return rowSource(row).contractor
}

export function rowMonth(row: InvoiceTableRow): Date {
  return rowSource(row).month
}

export function rowYear(row: InvoiceTableRow): number {
  return rowMonth(row).getUTCFullYear()
}

const VIEW_FILTERS: Record<
  InvoiceView,
  (row: InvoiceTableRow, ongoing: ReadonlySet<OpportunityId>) => boolean
> = {
  // Le dernier CRA d'une mission terminée reste à facturer.
  "clients-actifs": (row, ongoing) =>
    row.kind === "to_issue" || ongoing.has(row.invoice.opportunityId),
  annee: (row) => row.kind === "invoice",
  "en-attente": (row) => row.kind === "invoice" && row.invoice.status !== "PAYEE",
  all: (row) => row.kind === "invoice",
}

// Les lignes à établir passent devant, un rang illisible derrière.
const descendingKey = (row: InvoiceTableRow) =>
  row.kind === "to_issue" ? Number.MAX_SAFE_INTEGER : (row.invoice.rank ?? 0)

const ascendingKey = (row: InvoiceTableRow) =>
  row.kind === "invoice" && row.invoice.rank !== null ? row.invoice.rank : Number.MAX_SAFE_INTEGER

function byDescendingRank(a: InvoiceTableRow, b: InvoiceTableRow): number {
  return descendingKey(b) - descendingKey(a)
}

function byOldestMonth(a: InvoiceTableRow, b: InvoiceTableRow): number {
  return rowMonth(a).getTime() - rowMonth(b).getTime() || ascendingKey(a) - ascendingKey(b)
}

const VIEW_SORTS: Record<InvoiceView, (a: InvoiceTableRow, b: InvoiceTableRow) => number> = {
  "clients-actifs": byDescendingRank,
  annee: byDescendingRank,
  "en-attente": byOldestMonth,
  all: byDescendingRank,
}

export function invoiceRowsForView(data: BillingData, view: InvoiceView): InvoiceTableRow[] {
  const rows: InvoiceTableRow[] = [
    ...data.reportsToInvoice.map(
      (report) => ({ kind: "to_issue", id: report.id, report }) as const,
    ),
    ...data.invoices.map((invoice) => ({ kind: "invoice", id: invoice.id, invoice }) as const),
  ]
  return rows
    .filter((row) => VIEW_FILTERS[view](row, data.ongoingOpportunityIds))
    .sort(VIEW_SORTS[view])
}

type InvoiceSectionKind = "client" | "year"

export const INVOICE_VIEW_SECTIONS: Record<InvoiceView, InvoiceSectionKind | null> = {
  "clients-actifs": "client",
  annee: "year",
  "en-attente": null,
  all: "client",
}

export const INVOICE_VIEW_PAGES: Record<InvoiceView, { title: string; subtitle: string }> = {
  "clients-actifs": {
    title: "Clients actifs",
    subtitle: "Les factures des clients en mission, par client.",
  },
  annee: {
    title: "Bilan par année",
    subtitle: "Toutes les factures, par année.",
  },
  "en-attente": {
    title: "En attente de paiement",
    subtitle: "Émises et non réglées, les plus anciennes en premier.",
  },
  all: {
    title: "Journal de facturation",
    subtitle: "Toutes les factures, par client.",
  },
}

export interface InvoiceSections {
  readonly key: (row: InvoiceTableRow) => string
  readonly label: (key: string) => string
  readonly compare: (a: string, b: string) => number
}

const yearKey = (row: InvoiceTableRow) => String(rowYear(row))

// L'entreprise principale est le client, à défaut le cocontractant, intermédiaire quand il en diffère.
export function invoiceCompanies({
  client,
  contractor,
}: Pick<AdminInvoice, "client" | "contractor">) {
  const main = client ?? contractor
  return { main, intermediary: main.id === contractor.id ? null : contractor }
}

// Le client final, seulement quand un autre reçoit la facture.
export function finalClientOf(companies: Pick<AdminInvoice, "client" | "contractor">) {
  const { main, intermediary } = invoiceCompanies(companies)
  return intermediary === null ? null : main
}

export const rowCompanies = (row: InvoiceTableRow) => invoiceCompanies(rowSource(row))

// Une mission sans client ni intermédiaire se range sous son cocontractant.
export const groupCompany = (row: InvoiceTableRow) => rowCompanies(row).main

function clientSections(rows: readonly InvoiceTableRow[]): InvoiceSections {
  // La clé est l'identifiant : deux entreprises homonymes restent deux groupes.
  const names = new Map(rows.map(groupCompany).map(({ id, name }) => [id, name]))
  const nameOf = (id: string): string => {
    const name = names.get(id)
    if (name === undefined) throw new Error(`Unknown invoice group "${id}"`)
    return name
  }
  return {
    key: (row) => groupCompany(row).id,
    label: nameOf,
    compare: (a, b) => nameOf(a).localeCompare(nameOf(b), "fr"),
  }
}

export function invoiceSections(
  kind: InvoiceSectionKind,
  rows: readonly InvoiceTableRow[],
): InvoiceSections {
  switch (kind) {
    case "client":
      return clientSections(rows)
    case "year":
      return { key: yearKey, label: (year) => year, compare: (a, b) => b.localeCompare(a) }
    default:
      return assertNever(kind)
  }
}

export const invoicesOf = (rows: readonly InvoiceTableRow[]): AdminInvoice[] =>
  rows.flatMap((row) => (row.kind === "invoice" ? [row.invoice] : []))

export interface InvoiceRowTotals {
  // Une colonne sans rien à sommer reste vide : `null`, jamais zéro.
  readonly htCents: number | null
  readonly vatCents: number | null
  readonly ttcCents: number | null
  readonly contributionsCents: number | null
  readonly netAfterContributionsCents: number | null
  readonly taxProvisionCents: number | null
  readonly netCents: number | null
}

export function invoiceRowTotals(rows: readonly InvoiceTableRow[]): InvoiceRowTotals {
  const invoices = invoicesOf(rows)
  const { billed } = invoiceTotals(
    invoices.map(({ paidOn, amounts }) => ({
      paidOn,
      htCents: amounts.htCents,
      ttcCents: amounts.ttcCents,
    })),
  )
  // Sans taux, une facture n'entre dans aucun des montants qui en dépendent.
  const deductions = invoices.flatMap(({ amounts }) =>
    amounts.deductions.kind === "computed" ? [amounts.deductions] : [],
  )
  const sum = <T>(items: readonly T[], pick: (item: T) => number) =>
    items.length === 0 ? null : items.reduce((total, item) => total + pick(item), 0)

  const vatable = invoices.some(({ amounts }) => amounts.ttcCents !== null)

  return {
    htCents: invoices.length === 0 ? null : billed.htCents,
    vatCents: vatable ? sum(invoices, ({ amounts }) => amounts.vatCents) : null,
    ttcCents: vatable ? billed.ttcCents : null,
    contributionsCents: sum(deductions, (item) => item.contributionsCents),
    netAfterContributionsCents: sum(deductions, (item) => item.netAfterContributionsCents),
    taxProvisionCents: sum(deductions, (item) => item.taxProvisionCents),
    netCents: sum(deductions, (item) => item.netCents),
  }
}

export function invoiceGroupMeta(rows: readonly InvoiceTableRow[]): string {
  const count = invoicesOf(rows).length
  const { htCents } = invoiceRowTotals(rows)
  if (htCents === null) return "À établir"
  const noun = count > 1 ? "factures" : "facture"
  return `${count} ${noun} · ${formatEuroCents(htCents)} HT`
}

const RANK_LIST = new Intl.ListFormat("fr", { type: "conjunction" })

export function missingRanksMessage(ranks: readonly number[]): string {
  const list = RANK_LIST.format(ranks.map(String))
  return ranks.length > 1 ? `Factures n° ${list} manquantes` : `Facture n° ${list} manquante`
}
