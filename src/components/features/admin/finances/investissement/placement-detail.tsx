import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { enumBadge } from "@/components/features/admin/display/badges"
import { CompanyLink } from "@/components/features/admin/display/record-links"
import { StatementsBlock } from "@/components/features/admin/finances/investissement/StatementsBlock"
import { assertNever } from "@/lib/assert-never"
import {
  formatEuroCents,
  formatExactEuros,
  formatShare,
  formatSignedEuroCents,
} from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import {
  formatGainRate,
  GAIN_UNKNOWN_CAUSES,
  latestStatement,
  PLACEMENT_CATEGORY_ICONS,
  PLACEMENT_CATEGORY_LABELS,
  PLACEMENT_FIELD_LABELS as LABELS,
  PLACEMENT_STATUS_ICONS,
  PLACEMENT_STATUS_LABELS,
  yearFigures,
  yearGain,
  type ShownGain,
} from "@/lib/finances/placements"
import type { AdminPlacement } from "@/server/queries/finances"

interface Handlers {
  onEdit: () => void
  onAddStatement: () => void
  onEditStatement: (statement: AdminPlacement["statements"][number]) => void
}

function gainText(gain: ShownGain): string | null {
  switch (gain.kind) {
    case "empty":
      return null
    case "unknown":
      return `Inconnu, ${GAIN_UNKNOWN_CAUSES[gain.reason]}`
    case "known": {
      const amount = formatSignedEuroCents(gain.cents)
      return gain.rate === null ? amount : `${formatGainRate(gain.rate)}, soit ${amount}`
    }
    default:
      return assertNever(gain)
  }
}

// Sans cible, le placement est hors répartition ; avec une cible mais sans part, il n'y entre pas encore ou plus.
function shareText(targetShare: number | null, share: number | null): string {
  if (targetShare === null) return "Hors répartition"
  return share === null
    ? `Cible de ${formatShare(targetShare)}`
    : `${formatShare(share)} pour une cible de ${formatShare(targetShare)}`
}

export function buildPlacementDetail(
  placement: AdminPlacement,
  year: number,
  // Sa part des placements investis, en points ; `null` hors répartition.
  share: number | null,
  { onEdit, onAddStatement, onEditStatement }: Handlers,
): DetailContent {
  const { company, category, status, monthlyPaymentCents, paymentDay } = placement
  const latest = latestStatement(placement)

  return {
    title: placement.name,
    subtitle: placement.vehicle,
    badges: [headerBadge(status, PLACEMENT_STATUS_LABELS, PLACEMENT_STATUS_ICONS)],
    sections: [
      {
        rows: [
          {
            label: LABELS.category,
            value: enumBadge(category, PLACEMENT_CATEGORY_LABELS, PLACEMENT_CATEGORY_ICONS),
          },
          { label: LABELS.company, value: <CompanyLink company={company} /> },
          {
            label: LABELS.value,
            value: latest
              ? `${formatEuroCents(latest.valueCents)} au ${formatDateOnly(latest.on)}`
              : null,
          },
          {
            label: LABELS.gainOfYear(year),
            value: gainText(yearGain(yearFigures(placement, year))),
          },
          {
            label: LABELS.monthlyPayment,
            value:
              monthlyPaymentCents && paymentDay !== null
                ? `${formatExactEuros(monthlyPaymentCents)}, le ${paymentDay} du mois`
                : null,
          },
          { label: "Part et cible", value: shareText(placement.targetShare, share) },
        ],
      },
      textSection(LABELS.notes, placement.notes),
      // La clé renouvelle l'état du bloc d'un placement à l'autre.
      {
        block: (
          <StatementsBlock
            key={placement.id}
            placement={placement}
            onAdd={onAddStatement}
            onEdit={onEditStatement}
          />
        ),
      },
    ],
    onEdit,
  }
}
