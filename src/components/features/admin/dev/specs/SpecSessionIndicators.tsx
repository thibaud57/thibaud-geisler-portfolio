import type { ComponentProps } from "react"
import { CalendarDays, CirclePause } from "lucide-react"

import {
  RUNNING_CARD,
  runningCardOf,
  runningLinesOf,
} from "@/components/features/admin/dev/running-indicator"
import { IndicatorCards, StackedValue } from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { formatShortInstantDate } from "@/lib/date-time"
import { SPEC_SESSION_TYPE_LABELS } from "@/lib/dev/spec-sessions"
import { tintedIcon } from "@/lib/tinted-icon"
import type { SpecSessionIndicators as IndicatorsData } from "@/server/queries/dev-spec-sessions"

const CARDS = {
  waiting: { label: "En attente", icon: tintedIcon(CirclePause, "muted") },
  last: { label: "Dernière session", icon: tintedIcon(CalendarDays, "muted") },
  running: RUNNING_CARD,
} as const

type CardKey = keyof typeof CARDS

const WAITING_ICON = tintedIcon(CirclePause, "warning")

export function SpecSessionIndicators({ indicators }: { indicators: IndicatorsData }) {
  const { waiting, last, running } = indicators
  const cards = {
    ...CARDS,
    waiting: { ...CARDS.waiting, icon: waiting > 0 ? WAITING_ICON : CARDS.waiting.icon },
    running: runningCardOf(running),
  }
  const lines: Record<CardKey, ComponentProps<typeof StackedValue>["lines"]> = {
    waiting: {
      primary: String(waiting),
      secondary: waiting > 1 ? "réponses à donner" : "réponse à donner",
    },
    last: last && {
      primary: formatShortInstantDate(last.at),
      secondary: joinParts(SPEC_SESSION_TYPE_LABELS[last.type], last.projectName),
    },
    running: runningLinesOf(running),
  }

  return <IndicatorCards cards={cards} value={(key) => <StackedValue lines={lines[key]} />} />
}

export function SpecSessionIndicatorsSkeleton() {
  return <IndicatorCards cards={CARDS} value={() => <Skeleton className="h-9 w-24" />} />
}
