import { FileDown } from "lucide-react"

import { ContributionsAmount } from "@/components/features/admin/comptabilite/ContributionsAmount"
import {
  headerBadge,
  type DetailContent,
  type DetailRow,
} from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { CompanyLink } from "@/components/features/admin/display/record-links"
import { buildGuardedAssetUrl } from "@/lib/assets"
import { finalClientOf, invoiceCompanies } from "@/lib/comptabilite/invoice-views"
import {
  formatInvoiceQuantity,
  INVOICE_FIELD_LABELS as LABELS,
  INVOICE_STATUS_ICONS,
  INVOICE_STATUS_LABELS,
} from "@/lib/comptabilite/invoices"
import { formatBasisPoints, formatEuroCents, formatEuros } from "@/lib/currency"
import { formatDateOnly, formatMonthYear } from "@/lib/date-time"
import type { CompanyId } from "@/lib/ids"
import { capitalize } from "@/lib/text"
import type { AdminInvoice } from "@/server/queries/comptabilite"

function detailTitle(invoice: AdminInvoice): string {
  const { month } = invoice
  const { main, intermediary } = invoiceCompanies(invoice)
  const esn = intermediary ? ` (${intermediary.name})` : ""
  return `${capitalize(formatMonthYear(month))} - ${main.name}${esn}`
}

function ttcValue({ vatRateBp, amounts }: AdminInvoice): string {
  if (vatRateBp === null || amounts.ttcCents === null) return "Sans TVA (franchise en base)"
  return `${formatEuroCents(amounts.ttcCents)} (TVA ${formatBasisPoints(vatRateBp)})`
}

function amountRows(invoice: AdminInvoice, publisherCompanyId: CompanyId | null): DetailRow[] {
  const {
    amounts: { htCents, deductions },
    appliedRate,
  } = invoice
  const computed = deductions.kind === "computed" ? deductions : null

  return [
    { label: LABELS.quantity, value: formatInvoiceQuantity(invoice.quantity, invoice.unit) },
    { label: LABELS.dailyRate, value: formatEuros(invoice.dailyRate) },
    { label: LABELS.ht, value: formatEuroCents(htCents) },
    { label: LABELS.ttc, value: ttcValue(invoice) },
    {
      label: LABELS.contributions,
      value: (
        <ContributionsAmount
          amount={computed ? formatEuroCents(computed.contributionsCents) : null}
          rate={appliedRate}
          publisherCompanyId={publisherCompanyId}
        />
      ),
    },
    {
      label: LABELS.netAfterContributions,
      value: computed ? formatEuroCents(computed.netAfterContributionsCents) : null,
    },
    {
      label: LABELS.taxProvision,
      value:
        computed && appliedRate
          ? `${formatEuroCents(computed.taxProvisionCents)} (${formatBasisPoints(appliedRate.taxProvisionRateBp)})`
          : null,
    },
    { label: LABELS.net, value: computed ? formatEuroCents(computed.netCents) : null },
    { label: LABELS.issuedOn, value: formatDateOnly(invoice.issuedOn) },
    { label: LABELS.dueOn, value: formatDateOnly(invoice.dueOn) },
    { label: LABELS.paidOn, value: formatDateOnly(invoice.paidOn) },
  ]
}

export function buildInvoiceDetail(
  invoice: AdminInvoice,
  onEdit: () => void,
  publisherCompanyId: CompanyId | null,
): DetailContent {
  const { contractor, file } = invoice
  const finalClient = finalClientOf(invoice)

  return {
    title: detailTitle(invoice),
    subtitle: `${invoice.number} · ${invoice.phaseLabel}`,
    badges: [headerBadge(invoice.status, INVOICE_STATUS_LABELS, INVOICE_STATUS_ICONS)],
    sections: [
      {
        rows: [
          { label: LABELS.contractor, value: <CompanyLink company={contractor} /> },
          ...(finalClient
            ? [{ label: LABELS.client, value: <CompanyLink company={finalClient} /> }]
            : []),
          ...amountRows(invoice, publisherCompanyId),
        ],
      },
      textSection(LABELS.notes, invoice.notes),
    ],
    onEdit,
    linkActions: file
      ? [
          {
            key: "pdf",
            label: LABELS.file,
            icon: FileDown,
            href: buildGuardedAssetUrl(file.fileKey),
            download: true,
          },
        ]
      : [],
  }
}
