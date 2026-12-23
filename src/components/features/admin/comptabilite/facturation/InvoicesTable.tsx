"use client"

import { useCallback, useMemo, useState } from "react"
import { FilePlus } from "lucide-react"

import { DeleteInvoiceDialog } from "@/components/features/admin/comptabilite/facturation/DeleteInvoiceDialog"
import { invoiceColumns } from "@/components/features/admin/comptabilite/facturation/invoice-columns"
import { buildInvoiceDetail } from "@/components/features/admin/comptabilite/facturation/invoice-detail"
import { InvoiceFormDialog } from "@/components/features/admin/comptabilite/facturation/InvoiceFormDialog"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { DataTable } from "@/components/features/admin/table/DataTable"
import type { Sections } from "@/components/features/admin/table/sections"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { actionsColumn, enumFacet } from "@/components/features/admin/table/table-cells"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { Facet } from "@/lib/admin/facets"
import {
  groupCompany,
  INVOICE_VIEW_SECTIONS,
  invoiceGroupMeta,
  invoiceRowsForView,
  invoiceRowTotals,
  invoiceSections,
  invoicesOf,
  missingRanksMessage,
  rowContractor,
  rowMonth,
  rowStatus,
  rowYear,
  type InvoiceTableRow,
  type InvoiceView,
} from "@/lib/comptabilite/invoice-views"
import {
  INVOICE_FIELD_LABELS as LABELS,
  INVOICE_STATUS_LABELS,
  type InvoiceRowStatus,
} from "@/lib/comptabilite/invoices"
import { formatEuroCents } from "@/lib/currency"
import { formatMonthYear, ofMonthYear } from "@/lib/date-time"
import { BillingIcon } from "@/lib/icons"
import type { ActivityReportId } from "@/lib/ids"
import type { AdminInvoice, BillingData } from "@/server/queries/comptabilite"

const STATUSES: readonly InvoiceRowStatus[] = ["A_ETABLIR", "EN_ATTENTE", "EN_RETARD", "PAYEE"]

type FacetKey = "year" | "status" | "contractor"

// Les années viennent de toute la facturation, les autres options de ce que la vue montre.
function buildFacets(
  view: InvoiceView,
  data: BillingData,
  rows: readonly InvoiceTableRow[],
): readonly Facet<InvoiceTableRow, FacetKey>[] {
  const years = [
    ...new Set(
      [...data.invoices, ...data.reportsToInvoice].map(({ month }) => month.getUTCFullYear()),
    ),
  ].sort((a, b) => b - a)
  const contractors = [...new Map(rows.map(rowContractor).map(({ id, name }) => [id, name]))].sort(
    ([, a], [, b]) => a.localeCompare(b, "fr"),
  )

  return [
    {
      key: "year",
      label: LABELS.year,
      options: years.map((year) => ({ value: String(year), label: String(year) })),
      values: (row) => [String(rowYear(row))],
    },
    enumFacet(
      "status",
      LABELS.status,
      view === "clients-actifs" ? STATUSES : STATUSES.filter((status) => status !== "A_ETABLIR"),
      INVOICE_STATUS_LABELS,
      rowStatus,
    ),
    {
      key: "contractor",
      label: LABELS.contractor,
      options: contractors.map(([value, label]) => ({ value, label })),
      values: (row) => [rowContractor(row).id],
    },
  ]
}

function buildSections(
  view: InvoiceView,
  rows: readonly InvoiceTableRow[],
): Sections<InvoiceTableRow> | undefined {
  const kind = INVOICE_VIEW_SECTIONS[view]
  if (kind === null) return undefined
  return {
    ...invoiceSections(kind, rows),
    meta: invoiceGroupMeta,
    pinned: (row) => row.kind === "to_issue",
  }
}

// Une ligne « À établir » n'a pas de fiche : son nom et son clic mènent au formulaire.
function rowAriaLabel(row: InvoiceTableRow): string | undefined {
  return row.kind === "invoice"
    ? undefined
    : `Enregistrer la facture : ${formatMonthYear(rowMonth(row))}, ${groupCompany(row).name}`
}

type FormTarget =
  | { readonly invoice: AdminInvoice; readonly reportId?: never }
  | { readonly invoice: null; readonly reportId: ActivityReportId }

const totalCell = (cents: number | null) => (cents === null ? null : formatEuroCents(cents))

function footer(rows: readonly InvoiceTableRow[]) {
  const totals = invoiceRowTotals(rows)
  return {
    ht: totalCell(totals.htCents),
    vat: totalCell(totals.vatCents),
    ttc: totalCell(totals.ttcCents),
    contributions: totalCell(totals.contributionsCents),
    netAfterContributions: totalCell(totals.netAfterContributionsCents),
    taxProvision: totalCell(totals.taxProvisionCents),
    net: totalCell(totals.netCents),
  }
}

interface Props {
  data: BillingData
  view: InvoiceView
}

export function InvoicesTable({ data, view }: Props) {
  // Survit à la désélection : « Modifier » ferme la vue détail avant d'ouvrir le formulaire.
  const [formTarget, setFormTarget] = useState<FormTarget | null>(null)
  const rows = useMemo(() => invoiceRowsForView(data, view), [data, view])
  const invoices = useMemo(() => invoicesOf(rows), [rows])
  const build = useCallback(
    (invoice: AdminInvoice) =>
      buildInvoiceDetail(
        invoice,
        () => {
          setFormTarget({ invoice })
        },
        data.publisherCompanyId,
      ),
    [data.publisherCompanyId],
  )
  const { open: openDetail, dialog } = useRowDetail({ rows: invoices, build })
  const columns = useMemo(
    () => [
      ...invoiceColumns({
        view,
        vatLiable: data.vatLiable,
        publisherCompanyId: data.publisherCompanyId,
      }),
      actionsColumn<InvoiceTableRow>((row) =>
        row.kind === "invoice" ? (
          <>
            <EditRowButton
              label={`Modifier ${row.invoice.number}`}
              onClick={() => {
                setFormTarget({ invoice: row.invoice })
              }}
            />
            <DeleteInvoiceDialog invoice={row.invoice} />
          </>
        ) : (
          <RowActionButton
            aria-label={`Enregistrer la facture ${ofMonthYear(row.report.month)}`}
            onClick={() => {
              setFormTarget({ invoice: null, reportId: row.id })
            }}
          >
            <FilePlus className="size-4" />
          </RowActionButton>
        ),
      ),
    ],
    [view, data.vatLiable, data.publisherCompanyId],
  )
  const facets = useMemo(() => buildFacets(view, data, rows), [view, data, rows])
  const sections = useMemo(() => buildSections(view, rows), [view, rows])

  return (
    <>
      {view === "all" && data.missingRanks.length > 0 ? (
        <Alert variant="warning">
          <AlertTitle>{missingRanksMessage(data.missingRanks)}</AlertTitle>
          <AlertDescription>
            Les numéros doivent se suivre sans trou : enregistrez la facture ou vérifiez les numéros
            saisis.
          </AlertDescription>
        </Alert>
      ) : null}
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(row) => row.id}
        sections={sections}
        footer={footer}
        onRowClick={(row) => {
          if (row.kind === "invoice") openDetail(row.invoice)
          else setFormTarget({ invoice: null, reportId: row.id })
        }}
        rowLabel={(row) => (row.kind === "invoice" ? row.invoice.number : "")}
        rowAriaLabel={rowAriaLabel}
        facets={facets}
        searchPlaceholder="Rechercher une facture, un client, un numéro"
        noun={view === "clients-actifs" ? "ligne" : "facture"}
        empty={{
          icon: BillingIcon,
          title: "Aucune facture",
          description: "Aucune facture dans cette vue. Enregistrez-en une via le bouton ci-dessus.",
        }}
      />
      {dialog}
      {formTarget ? (
        <InvoiceFormDialog
          key={formTarget.invoice?.id ?? formTarget.reportId}
          invoice={formTarget.invoice}
          context={data.formContext}
          lockedReportId={formTarget.reportId}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setFormTarget(null)
          }}
        />
      ) : null}
    </>
  )
}
