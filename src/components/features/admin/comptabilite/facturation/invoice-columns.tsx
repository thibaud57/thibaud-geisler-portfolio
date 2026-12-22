import type { ReactNode } from "react"

import { ContributionsAmount } from "@/components/features/admin/comptabilite/ContributionsAmount"
import {
  INVOICE_COLUMN_WIDTHS as WIDTHS,
  invoiceDefaultVisibleColumns,
  type InvoiceColumnKey,
} from "@/components/features/admin/comptabilite/facturation/invoice-table-widths"
import { enumBadge } from "@/components/features/admin/display/badges"
import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { PdfDownloadLink } from "@/components/features/admin/display/PdfDownloadLink"
import { ClientCell } from "@/components/features/admin/table/ClientCell"
import type { Column } from "@/components/features/admin/table/DataTable"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import { hideableColumn, truncatedCell } from "@/components/features/admin/table/table-cells"
import { buildGuardedAssetUrl } from "@/lib/assets"
import {
  rowClient,
  rowContractor,
  rowCompanies,
  rowMonth,
  rowStatus,
  type InvoiceTableRow,
  type InvoiceView,
} from "@/lib/comptabilite/invoice-views"
import {
  formatInvoiceQuantity,
  INVOICE_FIELD_LABELS as LABELS,
  INVOICE_STATUS_ICONS,
  INVOICE_STATUS_LABELS,
  INVOICE_UNIT_LABELS,
} from "@/lib/comptabilite/invoices"
import { formatBasisPoints, formatEuroCents, formatEuros } from "@/lib/currency"
import { formatDateOnly, formatMonth, formatMonthYear } from "@/lib/date-time"
import type { CompanyId } from "@/lib/ids"
import { capitalize } from "@/lib/text"
import type { AdminInvoice, AdminReportToInvoice } from "@/server/queries/comptabilite"

type CellSpec = Pick<Column<InvoiceTableRow>, "cell" | "sortValue" | "searchValue">

// Une ligne « À établir » n'a que ce que son CRA sait déjà : le reste reste vide.
const issued = (render: (invoice: AdminInvoice) => ReactNode) => (row: InvoiceTableRow) =>
  row.kind === "invoice" ? render(row.invoice) : null

// Ce que le CRA laisse prévoir se lit en atténué tant que la facture n'existe pas.
function estimated(
  fromInvoice: (invoice: AdminInvoice) => string,
  fromReport: (report: AdminReportToInvoice) => string,
) {
  return function estimatedCell(row: InvoiceTableRow) {
    return row.kind === "invoice" ? (
      fromInvoice(row.invoice)
    ) : (
      <span className="text-muted-foreground">{fromReport(row.report)}</span>
    )
  }
}

const htCentsOf = (row: InvoiceTableRow) =>
  row.kind === "invoice" ? row.invoice.amounts.htCents : row.report.estimatedHtCents

// Une valeur absente se range avant toutes les autres, montants et dates étant positifs.
const sortBy = (pick: (invoice: AdminInvoice) => number | null) => (row: InvoiceTableRow) =>
  row.kind === "invoice" ? (pick(row.invoice) ?? -1) : -1

type Deduction =
  "contributionsCents" | "netAfterContributionsCents" | "taxProvisionCents" | "netCents"

const deductionOf = ({ amounts: { deductions } }: AdminInvoice, pick: Deduction): number | null =>
  deductions.kind === "computed" ? deductions[pick] : null

const formatCents = (cents: number | null) => (cents === null ? null : formatEuroCents(cents))

const deducted = (pick: Deduction): CellSpec => ({
  sortValue: sortBy((invoice) => deductionOf(invoice, pick)),
  cell: issued((invoice) => formatCents(deductionOf(invoice, pick))),
})

function missionCell(row: InvoiceTableRow) {
  const { main, intermediary } = rowCompanies(row)
  return (
    <ClientCell
      name={main.name}
      logoFilename={main.logoFilename}
      via={intermediary?.name ?? null}
    />
  )
}

function contributionsCell(publisherCompanyId: CompanyId | null) {
  return issued((invoice) => (
    <ContributionsAmount
      amount={formatCents(deductionOf(invoice, "contributionsCents"))}
      rate={invoice.appliedRate}
      publisherCompanyId={publisherCompanyId}
    />
  ))
}

function fileCell({ number, file }: AdminInvoice) {
  return file ? (
    <PdfDownloadLink
      href={buildGuardedAssetUrl(file.fileKey)}
      label={`PDF de la facture ${number}`}
      fileName={file.fileName}
    />
  ) : null
}

const AMOUNT = { align: "right", className: "tabular-nums" } as const
const DATE = { className: "tabular-nums" } as const

interface Options {
  view: InvoiceView
  vatLiable: boolean
  publisherCompanyId: CompanyId | null
}

export function invoiceColumns({
  view,
  vatLiable,
  publisherCompanyId,
}: Options): Column<InvoiceTableRow>[] {
  const visibleByDefault = invoiceDefaultVisibleColumns(view, vatLiable)

  const column = (
    key: Exclude<InvoiceColumnKey, "number">,
    spec: CellSpec & Pick<Column<InvoiceTableRow>, "align" | "className">,
  ): Column<InvoiceTableRow> => ({
    key,
    header: LABELS[key],
    width: WIDTHS[key],
    ...hideableColumn(visibleByDefault, key),
    ...spec,
  })

  return [
    {
      key: "number",
      header: LABELS.invoice,
      width: WIDTHS.number,
      identity: true,
      sortValue: sortBy((invoice) => invoice.rank),
      // Toujours affichée : elle porte la recherche, qu'une colonne masquée perdrait.
      searchValue: (row) =>
        [
          row.kind === "invoice" ? row.invoice.number : "",
          rowContractor(row).name,
          rowClient(row)?.name ?? "",
        ].join(" "),
      cell: (row) => (
        <StackedCell
          strong
          primary={row.kind === "invoice" ? row.invoice.number : <EmptyValue />}
          secondary={capitalize(formatMonthYear(rowMonth(row)))}
        />
      ),
    },
    column("mission", {
      sortValue: (row) => rowCompanies(row).main.name,
      cell: missionCell,
    }),
    column("month", {
      sortValue: (row) => rowMonth(row).getTime(),
      cell: (row) => capitalize(formatMonth(rowMonth(row))),
    }),
    column("year", {
      ...DATE,
      sortValue: sortBy((invoice) => invoice.month.getUTCFullYear()),
      cell: issued((invoice) => String(invoice.month.getUTCFullYear())),
    }),
    column("status", {
      cell: (row) => enumBadge(rowStatus(row), INVOICE_STATUS_LABELS, INVOICE_STATUS_ICONS),
    }),
    column("unit", { cell: issued((invoice) => INVOICE_UNIT_LABELS[invoice.unit]) }),
    column("quantity", {
      ...AMOUNT,
      sortValue: (row) => (row.kind === "invoice" ? row.invoice.quantity : row.report.workedDays),
      cell: estimated(
        (invoice) => formatInvoiceQuantity(invoice.quantity, invoice.unit),
        (report) => formatInvoiceQuantity(report.workedDays, "JOUR"),
      ),
    }),
    column("dailyRate", {
      ...AMOUNT,
      sortValue: (row) => (row.kind === "invoice" ? row.invoice.dailyRate : row.report.dailyRate),
      cell: estimated(
        (invoice) => formatEuros(invoice.dailyRate),
        (report) => formatEuros(report.dailyRate),
      ),
    }),
    column("ht", {
      ...AMOUNT,
      sortValue: htCentsOf,
      cell: estimated(
        (invoice) => formatEuroCents(invoice.amounts.htCents),
        (report) => formatEuroCents(report.estimatedHtCents),
      ),
    }),
    column("vatRate", {
      ...AMOUNT,
      sortValue: sortBy((invoice) => invoice.vatRateBp),
      cell: issued(({ vatRateBp }) => (vatRateBp === null ? null : formatBasisPoints(vatRateBp))),
    }),
    column("vat", {
      ...AMOUNT,
      sortValue: sortBy(({ vatRateBp, amounts }) => (vatRateBp === null ? null : amounts.vatCents)),
      cell: issued(({ vatRateBp, amounts }) =>
        vatRateBp === null ? null : formatEuroCents(amounts.vatCents),
      ),
    }),
    column("ttc", {
      ...AMOUNT,
      sortValue: sortBy(({ amounts }) => amounts.ttcCents),
      cell: issued(({ amounts }) => formatCents(amounts.ttcCents)),
    }),
    column("contributionRate", {
      ...AMOUNT,
      sortValue: sortBy(({ appliedRate }) => appliedRate?.contributionRateBp ?? null),
      cell: issued(({ appliedRate }) =>
        appliedRate ? formatBasisPoints(appliedRate.contributionRateBp) : null,
      ),
    }),
    column("contributions", {
      ...AMOUNT,
      ...deducted("contributionsCents"),
      cell: contributionsCell(publisherCompanyId),
    }),
    column("netAfterContributions", { ...AMOUNT, ...deducted("netAfterContributionsCents") }),
    column("taxProvision", { ...AMOUNT, ...deducted("taxProvisionCents") }),
    column("net", { ...AMOUNT, ...deducted("netCents") }),
    column("issuedOn", {
      ...DATE,
      sortValue: sortBy((invoice) => invoice.issuedOn.getTime()),
      cell: issued((invoice) => formatDateOnly(invoice.issuedOn)),
    }),
    column("dueOn", {
      ...DATE,
      sortValue: sortBy((invoice) => invoice.dueOn.getTime()),
      cell: issued((invoice) => formatDateOnly(invoice.dueOn)),
    }),
    column("paidOn", {
      ...DATE,
      sortValue: sortBy((invoice) => invoice.paidOn?.getTime() ?? null),
      cell: issued((invoice) => formatDateOnly(invoice.paidOn)),
    }),
    column("file", { cell: issued(fileCell) }),
    column("notes", {
      className: "text-muted-foreground",
      cell: issued((invoice) => truncatedCell(invoice.notes)),
    }),
  ]
}
