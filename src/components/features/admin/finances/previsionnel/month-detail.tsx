import type { ReactNode } from "react"

import { LinkedInvoices } from "@/components/features/admin/comptabilite/LinkedInvoices"
import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { companyBadges } from "@/components/features/admin/display/record-links"
import {
  euros,
  expectedAmount,
  partialAmount,
} from "@/components/features/admin/finances/previsionnel/forecast-amounts"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import { formatDays } from "@/lib/crm/opportunities"
import { formatWholeEuros } from "@/lib/currency"
import { formatMonthYear } from "@/lib/date-time"
import { FORECAST_FIELD_LABELS, type ForecastMonth } from "@/lib/finances/forecast"
import {
  FORECAST_STATE_ICONS,
  FORECAST_STATE_LABELS,
  isMixedMonth,
  projectedPart,
  shownNetCents,
} from "@/lib/finances/forecast-views"
import { capitalize } from "@/lib/text"

const withPrecision = (value: ReactNode, precision: ReactNode) => (
  <StackedCell wrap="always" primary={value} secondary={precision} />
)

function producedValue(month: ForecastMonth) {
  const amount = euros(month.producedCents)
  return isMixedMonth(month) ? withPrecision(amount, projectedPart(month.projectedCents)) : amount
}

// L'attendu seul prend la place de l'encaissé ; avec lui, il le précise.
function collectedRow({ collectedCents, expectedCents }: ForecastMonth) {
  const { collected, expected } = FORECAST_FIELD_LABELS
  if (expectedCents === 0) return { label: collected, value: euros(collectedCents) }
  if (collectedCents === 0) return { label: expected, value: expectedAmount(expectedCents) }
  return {
    label: collected,
    value: withPrecision(euros(collectedCents), `${formatWholeEuros(expectedCents)} attendus`),
  }
}

function subtitleOf({ adjustment, projectedCents }: ForecastMonth): string | null {
  if (adjustment) return "Ajusté à la main"
  return projectedCents === 0 ? null : "Projeté depuis les phases de mission"
}

export function buildMonthDetail(month: ForecastMonth, onEdit: () => void): DetailContent {
  const { deductionsCents, partial, invoices, paidInvoices } = month
  const net = shownNetCents(month)
  const subtitle = subtitleOf(month)

  return {
    title: capitalize(formatMonthYear(month.month)),
    ...(subtitle && { subtitle }),
    badges: [headerBadge(month.state, FORECAST_STATE_LABELS, FORECAST_STATE_ICONS)],
    sections: [
      {
        rows: [
          {
            label: FORECAST_FIELD_LABELS.clients,
            value: (
              <BadgeList labels={companyBadges(month.clients)} max={Infinity} noun="clients" />
            ),
          },
          {
            label: FORECAST_FIELD_LABELS.days,
            value: month.days === 0 ? null : formatDays(month.days),
          },
          { label: FORECAST_FIELD_LABELS.produced, value: producedValue(month) },
          {
            label: FORECAST_FIELD_LABELS.invoices,
            value: <LinkedInvoices invoices={invoices} max={Infinity} />,
          },
          collectedRow(month),
          {
            label: FORECAST_FIELD_LABELS.paidInvoices,
            value: <LinkedInvoices invoices={paidInvoices} max={Infinity} />,
          },
          {
            label: FORECAST_FIELD_LABELS.deductions,
            value: partialAmount(euros(deductionsCents), partial),
          },
          {
            label: FORECAST_FIELD_LABELS.net,
            value: partialAmount(net === null ? null : formatWholeEuros(net), partial),
          },
        ],
      },
    ],
    ...(month.adjustable && { onEdit }),
  }
}
