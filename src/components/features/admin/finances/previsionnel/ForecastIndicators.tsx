import type { ReactNode } from "react"
import Link from "next/link"
import { ChartLine, CircleCheck, Gauge, Wallet } from "lucide-react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { IndicatorCards, StackedValue } from "@/components/features/admin/display/FactCard"
import { ADMIN_ACCOUNTING_RATES_PATH } from "@/lib/admin/routes"
import { ACCOUNTING_RATE_FIELD_LABELS } from "@/lib/comptabilite/accounting-rates"
import { formatWholeEuros } from "@/lib/currency"
import { FORECAST_FIELD_LABELS } from "@/lib/finances/forecast"
import { isNetUnknown, projectedPart } from "@/lib/finances/forecast-views"
import { formatShare } from "@/lib/finances/placements"
import { countOf } from "@/lib/text"
import { tintedIcon } from "@/lib/tinted-icon"
import { STANDALONE_LINK_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"
import type { ForecastYear } from "@/server/queries/forecast"

type CardKey = "collected" | "produced" | "net" | "ceiling"

const CEILING_ICONS = {
  success: tintedIcon(Gauge, "success"),
  warning: tintedIcon(Gauge, "warning"),
  destructive: tintedIcon(Gauge, "destructive"),
  none: tintedIcon(Gauge, "muted"),
} as const

// La carte du plafond prend son icône du ton mesuré.
const CARDS = {
  collected: { label: FORECAST_FIELD_LABELS.collected, icon: tintedIcon(CircleCheck, "success") },
  produced: { label: FORECAST_FIELD_LABELS.produced, icon: tintedIcon(ChartLine, "info") },
  net: { label: "Net encaissé", icon: tintedIcon(Wallet, "muted") },
} as const satisfies Record<Exclude<CardKey, "ceiling">, unknown>

// L'année du jour compte l'attendu, une année passée le seul encaissé.
interface Props {
  year: ForecastYear
  current: boolean
}

export function ForecastIndicators({ year, current }: Props) {
  const { indicators, ceilingCents } = year
  const { collectedCents, paidCount, invoiceCount, producedCents, projectedCents, ceiling } =
    indicators
  const paid = `${countOf(paidCount, "facture")} ${paidCount > 1 ? "payées" : "payée"}`

  const values: Record<CardKey, ReactNode> = {
    collected: (
      <StackedValue lines={{ primary: formatWholeEuros(collectedCents), secondary: paid }} />
    ),
    produced: (
      <StackedValue
        lines={{
          primary: formatWholeEuros(producedCents),
          secondary: current ? projectedPart(projectedCents) : countOf(invoiceCount, "facture"),
        }}
      />
    ),
    net: (
      <StackedValue
        lines={{
          primary: isNetUnknown(indicators) ? null : formatWholeEuros(indicators.netCents),
          secondary: `cotisations et impôt déduits${indicators.partial ? " · partiel" : ""}`,
        }}
      />
    ),
    ceiling:
      ceiling && ceilingCents !== null ? (
        <StackedValue
          lines={{
            primary: formatShare(ceiling.share * 100),
            secondary: `${formatWholeEuros(indicators.expectedTotalCents)} ${current ? "attendus sur" : "sur"} ${formatWholeEuros(ceilingCents)}`,
          }}
        />
      ) : (
        <>
          <EmptyValue />
          <Link
            href={ADMIN_ACCOUNTING_RATES_PATH}
            prefetch={false}
            className={cn("text-xs", STANDALONE_LINK_CLASS)}
          >
            Renseigner le plafond
          </Link>
        </>
      ),
  }

  return (
    <IndicatorCards
      cards={{
        ...CARDS,
        ceiling: {
          label: ACCOUNTING_RATE_FIELD_LABELS.microCeiling,
          icon: CEILING_ICONS[ceiling?.tone ?? "none"],
        },
      }}
      value={(key) => values[key]}
    />
  )
}
