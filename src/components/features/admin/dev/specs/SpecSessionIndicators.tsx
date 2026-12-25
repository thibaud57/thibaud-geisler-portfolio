import type { ComponentProps } from "react"
import { CalendarDays, CirclePause, GitPullRequest } from "lucide-react"

import { countedCard } from "@/components/features/admin/dev/counted-card"
import { RUNNING, runningLinesOf } from "@/components/features/admin/dev/running-indicator"
import { IndicatorCards, StackedValue } from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { formatShortInstantDate } from "@/lib/date-time"
import { SPEC_SESSION_TYPE_LABELS } from "@/lib/dev/spec-sessions"
import { tintedIcon } from "@/lib/tinted-icon"
import type { SpecSessionIndicators as IndicatorsData } from "@/server/queries/dev-spec-sessions"

const WAITING = countedCard("En attente", CirclePause, "warning")
const TO_REVIEW = countedCard("PR à relire", GitPullRequest, "warning")

const CARDS = {
  waiting: WAITING.idle,
  last: { label: "Dernière session", icon: tintedIcon(CalendarDays, "muted") },
  running: RUNNING.idle,
  toReview: TO_REVIEW.idle,
} as const

type CardKey = keyof typeof CARDS

export function SpecSessionIndicators({ indicators }: { indicators: IndicatorsData }) {
  const { waiting, last, running, toReview } = indicators
  const cards = {
    ...CARDS,
    waiting: WAITING.of(waiting),
    running: RUNNING.of(running),
    toReview: TO_REVIEW.of(toReview),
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
    toReview: { primary: String(toReview), secondary: "ouvertes par les sessions" },
  }

  return <IndicatorCards cards={cards} value={(key) => <StackedValue lines={lines[key]} />} />
}

export function SpecSessionIndicatorsSkeleton() {
  return <IndicatorCards cards={CARDS} value={() => <Skeleton className="h-9 w-24" />} />
}
