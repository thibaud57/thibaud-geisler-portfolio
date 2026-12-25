import { FileDown } from "lucide-react"

import {
  urssafContributions,
  urssafRevenue,
} from "@/components/features/admin/comptabilite/declarations/urssaf-columns"
import {
  vatBase,
  vatCollected,
  vatDeductible,
  vatDepositsImputed,
  vatPayable,
  vatSelfAssessed,
} from "@/components/features/admin/comptabilite/declarations/vat-columns"
import { LinkedInvoices } from "@/components/features/admin/comptabilite/LinkedInvoices"
import { LinkedPurchases } from "@/components/features/admin/comptabilite/LinkedPurchases"
import {
  headerBadge,
  type DetailContent,
  type DetailRow,
} from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { buildGuardedAssetUrl } from "@/lib/assets"
import {
  deductibleParts,
  isDeposit,
  selfAssessedText,
  type DeclarationRow,
  type UrssafRow,
  type VatRow,
} from "@/lib/comptabilite/declaration-views"
import {
  DECLARATION_FIELD_LABELS as LABELS,
  DECLARATION_ROW_STATUS_LABELS,
  DECLARATION_STATUS_ICONS,
  VAT_DECLARATION_KIND_LABELS,
  vatPeriodTitle,
} from "@/lib/comptabilite/declarations"
import { formatWholeEuros } from "@/lib/currency"
import { formatDateOnly, formatMonthYear } from "@/lib/date-time"
import type { CompanyId } from "@/lib/ids"
import { capitalize } from "@/lib/text"

const invoicesRow = ({ invoices }: Pick<DeclarationRow, "invoices">): DetailRow => ({
  label: LABELS.invoices,
  value: <LinkedInvoices invoices={invoices} max={Infinity} />,
})

interface Frame {
  onEdit: () => void
}

interface Content extends Frame {
  title: string
  subtitle: string
  // Les factures liées puis les montants de la vue, dans l'ordre des colonnes, avant les dates.
  rows: readonly DetailRow[]
}

// Le cadre commun aux deux vues : statut, dates, notes et justificatif.
function declarationDetail(
  period: DeclarationRow,
  { title, subtitle, rows, onEdit }: Content,
): DetailContent {
  const file = period.record?.file

  return {
    title,
    subtitle,
    badges: [
      headerBadge(period.rowStatus, DECLARATION_ROW_STATUS_LABELS, DECLARATION_STATUS_ICONS),
    ],
    sections: [
      {
        rows: [
          ...rows,
          { label: LABELS.dueOn, value: formatDateOnly(period.dueOn) },
          { label: LABELS.declaredOn, value: formatDateOnly(period.record?.declaredOn ?? null) },
          { label: LABELS.debitedOn, value: formatDateOnly(period.record?.debitedOn ?? null) },
        ],
      },
      textSection(LABELS.notes, period.record?.notes),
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

export function buildUrssafDetail(
  period: UrssafRow,
  { publisherCompanyId, ...frame }: Frame & { publisherCompanyId: CompanyId | null },
): DetailContent {
  return declarationDetail(period, {
    ...frame,
    title: capitalize(formatMonthYear(period.month)),
    subtitle: "Déclaration URSSAF",
    rows: [
      invoicesRow(period),
      { label: LABELS.revenue, value: urssafRevenue(period) },
      { label: LABELS.contributions, value: urssafContributions(period, publisherCompanyId) },
    ],
  })
}

// Un acompte 3514 ne porte que son montant : ni les autres, ni factures ni achats liés.
function vatAmountRows(period: VatRow): readonly DetailRow[] {
  if (isDeposit(period)) {
    const { depositCents } = period
    return [
      {
        label: LABELS.deposit,
        value: depositCents === null ? null : formatWholeEuros(depositCents),
      },
    ]
  }
  return [
    invoicesRow(period),
    {
      label: LABELS.purchases,
      value: <LinkedPurchases purchases={period.purchases} max={Infinity} />,
    },
    { label: LABELS.base, value: vatBase(period, formatWholeEuros) },
    { label: LABELS.collected, value: vatCollected(period, formatWholeEuros) },
    {
      label: LABELS.selfAssessed,
      value: vatSelfAssessed(period, formatWholeEuros, selfAssessedText(period)),
    },
    {
      label: LABELS.deductible,
      value: vatDeductible(period, formatWholeEuros, deductibleParts(period)),
    },
    { label: LABELS.depositsImputed, value: vatDepositsImputed(period, formatWholeEuros) },
    { label: LABELS.payable, value: vatPayable(period, formatWholeEuros) },
  ]
}

export function buildVatDetail(period: VatRow, frame: Frame): DetailContent {
  return declarationDetail(period, {
    ...frame,
    title: vatPeriodTitle(period),
    subtitle: VAT_DECLARATION_KIND_LABELS[period.kind],
    rows: vatAmountRows(period),
  })
}
