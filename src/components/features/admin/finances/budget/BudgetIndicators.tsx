import type { ReactNode } from "react"
import { CalendarClock, CalendarRange, Coins, LifeBuoy } from "lucide-react"

import {
  IndicatorCards,
  StackedValue,
  TextValue,
} from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import { formatEuroCents, formatWholeEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import {
  showsVitalMinimum,
  type BudgetView,
  type budgetIndicators,
} from "@/lib/finances/budget-views"
import { tintedIcon } from "@/lib/tinted-icon"

type Indicators = ReturnType<typeof budgetIndicators>

const CARDS = {
  monthlyCents: { label: "Par mois", icon: tintedIcon(Coins, "muted") },
  yearlyCents: { label: "Par an", icon: tintedIcon(CalendarRange, "muted") },
  vitalCents: { label: "Minimum vital", icon: tintedIcon(LifeBuoy, "info") },
  next: { label: "Prochain prélèvement", icon: tintedIcon(CalendarClock, "muted") },
} as const satisfies Record<keyof Indicators, unknown>

const CARDS_WITHOUT_VITAL = {
  monthlyCents: CARDS.monthlyCents,
  yearlyCents: CARDS.yearlyCents,
  next: CARDS.next,
}

interface CardsProps {
  withVital: boolean
  value: (key: keyof Indicators) => ReactNode
}

function BudgetCards({ withVital, value }: CardsProps) {
  return withVital ? (
    <IndicatorCards cards={CARDS} value={value} />
  ) : (
    <IndicatorCards cards={CARDS_WITHOUT_VITAL} value={(key) => value(key)} />
  )
}

interface Props {
  indicators: Indicators
  // Détail du coût par mois quand il mêle plusieurs natures.
  monthlyHint: string | null
}

export function BudgetIndicators({ indicators, monthlyHint }: Props) {
  const { monthlyCents, yearlyCents, vitalCents, next } = indicators
  const values: Record<keyof Indicators, ReactNode> = {
    monthlyCents: (
      <StackedValue lines={{ primary: formatEuroCents(monthlyCents), secondary: monthlyHint }} />
    ),
    yearlyCents: <TextValue>{formatWholeEuros(yearlyCents)}</TextValue>,
    vitalCents: (
      <StackedValue
        lines={{
          primary: formatEuroCents(vitalCents),
          secondary: "dépenses et prêts, sans les versements",
        }}
      />
    ),
    next: (
      <StackedValue
        lines={
          next && {
            primary: formatDateOnly(next.on),
            secondary: `${next.name}, ${formatEuroCents(next.amountCents)}`,
          }
        }
      />
    ),
  }
  return <BudgetCards withVital={vitalCents !== null} value={(key) => values[key]} />
}

export function BudgetIndicatorsSkeleton({ view }: { view: BudgetView }) {
  return (
    <BudgetCards
      withVital={showsVitalMinimum(view)}
      value={() => <Skeleton className="h-5 w-24" />}
    />
  )
}
