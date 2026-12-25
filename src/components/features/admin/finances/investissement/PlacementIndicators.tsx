import type { ReactNode } from "react"
import { Repeat, Target, TrendingUp, Wallet } from "lucide-react"

import { IndicatorCards, StackedValue } from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import { formatExactEuros, formatWholeEuros } from "@/lib/currency"
import { yearGainLines, type placementIndicators } from "@/lib/finances/placement-views"
import { formatGap, gapPosition, PLACEMENT_FIELD_LABELS } from "@/lib/finances/placements"
import { countOf } from "@/lib/text"
import { tintedIcon } from "@/lib/tinted-icon"

type Indicators = ReturnType<typeof placementIndicators>

type CardKey = "value" | "gain" | "payments" | "gap"

const cardsOf = (year: number) =>
  ({
    value: { label: "Valeur totale", icon: tintedIcon(Wallet, "muted") },
    gain: {
      label: PLACEMENT_FIELD_LABELS.gainOfYear(year),
      icon: tintedIcon(TrendingUp, "success"),
    },
    payments: { label: "Versements", icon: tintedIcon(Repeat, "muted") },
    gap: { label: "Plus gros écart", icon: tintedIcon(Target, "warning") },
  }) as const satisfies Record<CardKey, unknown>

function valuesOf(indicators: Indicators): Record<CardKey, ReactNode> {
  const { gain, fedCount, widestGap } = indicators
  return {
    value: (
      <StackedValue
        lines={{
          primary: formatWholeEuros(indicators.valueCents),
          secondary: `dont ${formatWholeEuros(indicators.investedCents)} investis`,
        }}
      />
    ),
    gain: <StackedValue lines={yearGainLines(gain)} />,
    payments: (
      <StackedValue
        lines={{
          primary: `${formatExactEuros(indicators.monthlyPaymentCents)} par mois`,
          secondary: `${countOf(fedCount, "placement")} ${fedCount > 1 ? "alimentés" : "alimenté"}`,
        }}
      />
    ),
    gap: (
      <StackedValue
        lines={
          widestGap && {
            primary: formatGap(widestGap.points),
            secondary: `${widestGap.name}, ${gapPosition(widestGap.points)}`,
          }
        }
      />
    ),
  }
}

export function PlacementIndicators({
  indicators,
  year,
}: {
  indicators: Indicators
  year: number
}) {
  const values = valuesOf(indicators)
  return <IndicatorCards cards={cardsOf(year)} value={(key) => values[key]} />
}

export function PlacementIndicatorsSkeleton({ year }: { year: number }) {
  return <IndicatorCards cards={cardsOf(year)} value={() => <Skeleton className="h-5 w-24" />} />
}
