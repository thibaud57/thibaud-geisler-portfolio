import type { ComponentProps } from "react"
import { CalendarDays, CircleCheck, FolderKanban, LoaderCircle, TriangleAlert } from "lucide-react"

import { IndicatorCards, StackedValue } from "@/components/features/admin/display/FactCard"
import { Skeleton } from "@/components/ui/skeleton"
import { formatShortInstantDate } from "@/lib/date-time"
import { auditNameOf } from "@/lib/dev/audits"
import { countOf } from "@/lib/text"
import { tintedIcon } from "@/lib/tinted-icon"
import type { AuditIndicatorsData } from "@/server/queries/dev-audits"

const CARDS = {
  open: { label: "Constats ouverts", icon: tintedIcon(TriangleAlert, "warning") },
  last: { label: "Dernier audit", icon: tintedIcon(CalendarDays, "muted") },
  running: { label: "En cours", icon: tintedIcon(LoaderCircle, "muted") },
  projects: { label: "Projets suivis", icon: tintedIcon(FolderKanban, "muted") },
} as const

type CardKey = keyof typeof CARDS

const NOTHING_OPEN_ICON = tintedIcon(CircleCheck, "success")
const RUNNING_ICON = tintedIcon(LoaderCircle, "info")

export function AuditIndicators({ indicators }: { indicators: AuditIndicatorsData }) {
  const { open, critical, last, running, projects } = indicators
  const cards = {
    ...CARDS,
    open: { ...CARDS.open, icon: open === 0 ? NOTHING_OPEN_ICON : CARDS.open.icon },
    running: { ...CARDS.running, icon: running > 0 ? RUNNING_ICON : CARDS.running.icon },
  }
  const lines: Record<CardKey, ComponentProps<typeof StackedValue>["lines"]> = {
    open: { primary: String(open), secondary: countOf(critical, "critique") },
    last: last && {
      primary: formatShortInstantDate(last.at),
      secondary: auditNameOf(last.kind, last.projectName),
    },
    running: { primary: String(running), secondary: "file d'agent-os" },
    projects: { primary: String(projects), secondary: "lecture GitHub" },
  }

  return <IndicatorCards cards={cards} value={(key) => <StackedValue lines={lines[key]} />} />
}

export function AuditIndicatorsSkeleton() {
  return <IndicatorCards cards={CARDS} value={() => <Skeleton className="h-9 w-24" />} />
}
