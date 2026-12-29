import { FileDown } from "lucide-react"

import { LinkedVatPeriod } from "@/components/features/admin/comptabilite/LinkedVatPeriod"
import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { enumBadge } from "@/components/features/admin/display/badges"
import { RecordLink } from "@/components/features/admin/display/record-links"
import { expenseDetailHref } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import { buildGuardedAssetUrl } from "@/lib/assets"
import {
  PURCHASE_CATEGORY_ICONS,
  PURCHASE_CATEGORY_LABELS,
  PURCHASE_FIELD_LABELS as LABELS,
  PURCHASE_STATUS_ICONS,
  PURCHASE_STATUS_LABELS,
  PURCHASE_VAT_KIND_LABELS,
} from "@/lib/comptabilite/purchases"
import { formatBasisPoints, formatEuroCents } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import type { AdminPurchase } from "@/server/queries/comptabilite"

function vatValue({ vatKind, vatCents }: AdminPurchase): string {
  switch (vatKind) {
    case "FACTUREE":
      return formatEuroCents(vatCents)
    case "AUTOLIQUIDEE":
      return `${formatEuroCents(vatCents)} (autoliquidée)`
    case "SANS_TVA":
      return PURCHASE_VAT_KIND_LABELS.SANS_TVA
    default:
      return assertNever(vatKind)
  }
}

export function buildPurchaseDetail(purchase: AdminPurchase, onEdit: () => void): DetailContent {
  const { file, vatPeriod, recoverableCents, expense } = purchase

  return {
    title: purchase.label,
    subtitle: [purchase.invoiceNumber, purchase.supplier].filter(Boolean).join(" · "),
    badges: [headerBadge(purchase.status, PURCHASE_STATUS_LABELS, PURCHASE_STATUS_ICONS)],
    sections: [
      {
        rows: [
          {
            label: LABELS.category,
            value: enumBadge(purchase.category, PURCHASE_CATEGORY_LABELS, PURCHASE_CATEGORY_ICONS),
          },
          {
            label: LABELS.vatDeclaration,
            value: vatPeriod ? <LinkedVatPeriod period={vatPeriod} /> : null,
          },
          {
            label: LABELS.budgetLine,
            value: expense ? (
              <RecordLink href={expenseDetailHref(expense.id)}>{expense.name}</RecordLink>
            ) : null,
          },
          {
            label: LABELS.professionalShareValue,
            value: formatBasisPoints(purchase.professionalShare * 100),
          },
          { label: LABELS.ht, value: formatEuroCents(purchase.htCents) },
          { label: LABELS.vatKind, value: vatValue(purchase) },
          { label: LABELS.ttc, value: formatEuroCents(purchase.ttcCents) },
          {
            label: LABELS.recoverable,
            value: recoverableCents ? formatEuroCents(recoverableCents) : null,
          },
          { label: LABELS.issuedOn, value: formatDateOnly(purchase.issuedOn) },
          { label: LABELS.paidOn, value: formatDateOnly(purchase.paidOn) },
        ],
      },
      textSection(LABELS.notes, purchase.notes),
    ],
    onEdit,
    linkActions: file
      ? [
          {
            key: "file",
            label: LABELS.file,
            icon: FileDown,
            href: buildGuardedAssetUrl(file.fileKey),
            download: true,
          },
        ]
      : [],
  }
}
