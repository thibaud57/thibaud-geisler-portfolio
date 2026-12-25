import {
  PURCHASE_COLUMN_WIDTHS as WIDTHS,
  PURCHASE_DEFAULT_COLUMNS,
  type PurchaseColumnKey,
} from "@/components/features/admin/comptabilite/achats/purchase-table-widths"
import { LinkedVatPeriod } from "@/components/features/admin/comptabilite/LinkedVatPeriod"
import { enumBadge } from "@/components/features/admin/display/badges"
import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import { PdfDownloadLink } from "@/components/features/admin/display/PdfDownloadLink"
import type { Column } from "@/components/features/admin/table/DataTable"
import {
  AMOUNT_COLUMN,
  DATE_COLUMN,
  hideableColumn,
  truncatedCell,
} from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { assertNever } from "@/lib/assert-never"
import { buildGuardedAssetUrl } from "@/lib/assets"
import { purchaseYear } from "@/lib/comptabilite/purchase-views"
import {
  PURCHASE_CATEGORY_ICONS,
  PURCHASE_CATEGORY_LABELS,
  PURCHASE_FIELD_LABELS as LABELS,
  PURCHASE_STATUS_ICONS,
  PURCHASE_STATUS_LABELS,
} from "@/lib/comptabilite/purchases"
import { formatBasisPoints, formatEuroCents } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import type { AdminPurchase } from "@/server/queries/comptabilite"

const HEADERS: Record<PurchaseColumnKey, string> = {
  purchase: LABELS.purchase,
  status: LABELS.status,
  category: LABELS.category,
  year: LABELS.year,
  vatDeclaration: LABELS.vatDeclaration,
  budgetLine: LABELS.budgetLine,
  ht: LABELS.ht,
  vat: LABELS.vatKind,
  ttc: LABELS.ttc,
  professionalShare: LABELS.professionalShareValue,
  recoverable: LABELS.recoverable,
  issuedOn: LABELS.issuedOn,
  paidOn: LABELS.paidOn,
  invoiceNumber: LABELS.invoiceNumber,
  notes: LABELS.notes,
  file: LABELS.file,
}

const SELF_ASSESSED_HINT = "Autoliquidée : à déclarer et à récupérer"

// Une TVA autoliquidée ne se paie pas au fournisseur : elle se lit en atténué.
function vatCell({ vatKind, vatCents }: AdminPurchase) {
  const amount = formatEuroCents(vatCents)
  switch (vatKind) {
    case "FACTUREE":
      return amount
    case "AUTOLIQUIDEE":
      return (
        <FocusableTooltip
          label={SELF_ASSESSED_HINT}
          name={`${amount}, ${SELF_ASSESSED_HINT}`}
          className="rounded-sm text-muted-foreground"
        >
          {amount}
        </FocusableTooltip>
      )
    case "SANS_TVA":
      return null
    default:
      return assertNever(vatKind)
  }
}

function fileCell({ label, file }: AdminPurchase) {
  return file ? (
    <PdfDownloadLink
      href={buildGuardedAssetUrl(file.fileKey)}
      text={LABELS.file}
      label={`${LABELS.file} : ${label}`}
      fileName={file.fileName}
    />
  ) : null
}

type CellSpec = Pick<Column<AdminPurchase>, "cell" | "sortValue" | "align" | "className">

export function purchaseColumns(): Column<AdminPurchase>[] {
  const column = (
    key: Exclude<PurchaseColumnKey, "purchase">,
    spec: CellSpec,
  ): Column<AdminPurchase> => ({
    key,
    header: HEADERS[key],
    width: WIDTHS[key],
    ...hideableColumn(PURCHASE_DEFAULT_COLUMNS, key),
    ...spec,
  })

  return [
    {
      key: "purchase",
      header: HEADERS.purchase,
      width: WIDTHS.purchase,
      identity: true,
      sortValue: (row) => row.label,
      // Toujours affichée : elle porte la recherche, qu'une colonne masquée perdrait.
      searchValue: (row) => [row.label, row.supplier, row.invoiceNumber ?? ""].join(" "),
      cell: (row) => <TitleCell title={row.label} subtitle={row.supplier} />,
    },
    column("status", {
      cell: (row) => enumBadge(row.status, PURCHASE_STATUS_LABELS, PURCHASE_STATUS_ICONS),
    }),
    column("category", {
      cell: (row) => enumBadge(row.category, PURCHASE_CATEGORY_LABELS, PURCHASE_CATEGORY_ICONS),
    }),
    column("year", { ...DATE_COLUMN, cell: (row) => String(purchaseYear(row)) }),
    column("vatDeclaration", {
      cell: (row) => (row.vatPeriod ? <LinkedVatPeriod period={row.vatPeriod} /> : null),
    }),
    column("budgetLine", { cell: (row) => truncatedCell(row.expense?.name) }),
    column("ht", {
      ...AMOUNT_COLUMN,
      sortValue: (row) => row.htCents,
      cell: (row) => formatEuroCents(row.htCents),
    }),
    column("vat", { ...AMOUNT_COLUMN, sortValue: (row) => row.vatCents, cell: vatCell }),
    column("ttc", {
      ...AMOUNT_COLUMN,
      sortValue: (row) => row.ttcCents,
      cell: (row) => formatEuroCents(row.ttcCents),
    }),
    column("professionalShare", {
      ...AMOUNT_COLUMN,
      cell: (row) => formatBasisPoints(row.professionalShare * 100),
    }),
    column("recoverable", {
      ...AMOUNT_COLUMN,
      sortValue: (row) => row.recoverableCents,
      cell: (row) => (row.recoverableCents ? formatEuroCents(row.recoverableCents) : null),
    }),
    column("issuedOn", {
      ...DATE_COLUMN,
      sortValue: (row) => row.issuedOn.getTime(),
      cell: (row) => formatDateOnly(row.issuedOn),
    }),
    column("paidOn", {
      ...DATE_COLUMN,
      // Sans paiement, avant toute date.
      sortValue: (row) => row.paidOn?.getTime() ?? -1,
      cell: (row) => formatDateOnly(row.paidOn),
    }),
    column("invoiceNumber", { cell: (row) => truncatedCell(row.invoiceNumber) }),
    column("notes", {
      className: "text-muted-foreground",
      cell: (row) => truncatedCell(row.notes),
    }),
    column("file", { cell: fileCell }),
  ]
}
