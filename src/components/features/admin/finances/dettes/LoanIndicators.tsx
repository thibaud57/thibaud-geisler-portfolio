import type { ReactNode } from "react"
import { Banknote, CalendarClock, CircleCheck, TrendingUp } from "lucide-react"

import { IndicatorCards, StackedValue } from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import { formatEuroCents } from "@/lib/currency"
import { formatShortMonthYear } from "@/lib/date-time"
import type { loanIndicators } from "@/lib/finances/loan-views"
import { countOf } from "@/lib/text"
import { tintedIcon } from "@/lib/tinted-icon"

type Indicators = ReturnType<typeof loanIndicators>

type CardKey = "owed" | "monthly" | "nextRepaid" | "repaidInYear"

const cardsOf = (year: number) =>
  ({
    owed: { label: "Restant dû", icon: tintedIcon(Banknote, "muted") },
    monthly: { label: "Par mois", icon: tintedIcon(CalendarClock, "muted") },
    nextRepaid: { label: "Prochain prêt soldé", icon: tintedIcon(CircleCheck, "success") },
    repaidInYear: { label: `Remboursé en ${year}`, icon: tintedIcon(TrendingUp, "success") },
  }) as const satisfies Record<CardKey, unknown>

function valuesOf(indicators: Indicators): Record<CardKey, ReactNode> {
  return {
    owed: (
      <StackedValue
        lines={
          indicators && {
            primary: formatEuroCents(indicators.owedCents),
            secondary: `${countOf(indicators.owedCount, "prêt")} en cours`,
          }
        }
      />
    ),
    monthly: (
      <StackedValue
        lines={
          indicators && {
            primary: formatEuroCents(indicators.monthlyCents),
            secondary: "assurance comprise",
          }
        }
      />
    ),
    nextRepaid: (
      <StackedValue
        lines={
          indicators?.nextRepaid
            ? {
                primary: formatShortMonthYear(indicators.nextRepaid.on),
                secondary: indicators.nextRepaid.name,
              }
            : null
        }
      />
    ),
    repaidInYear: (
      <StackedValue
        lines={
          indicators && {
            primary: formatEuroCents(indicators.repaidInYearCents),
            secondary: "en capital, depuis janvier",
          }
        }
      />
    ),
  }
}

export function LoanIndicators({ indicators, year }: { indicators: Indicators; year: number }) {
  const values = valuesOf(indicators)
  return <IndicatorCards cards={cardsOf(year)} value={(key) => values[key]} />
}

export function LoanIndicatorsSkeleton({ year }: { year: number }) {
  return <IndicatorCards cards={cardsOf(year)} value={() => <Skeleton className="h-5 w-24" />} />
}
