import type { ReactNode } from "react"
import Link from "next/link"
import { CalendarCheck, CircleAlert, CircleDashed } from "lucide-react"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { StatusDot } from "@/components/ui/status-dot"
import { missionPagePath } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import { WORK_MODE_LABELS } from "@/lib/contract-terms"
import { formatDayCount } from "@/lib/crm/opportunities"
import { formatDateOnly, formatMonth } from "@/lib/date-time"
import {
  monthReportState,
  progressPercent,
  type HomeMission,
  type MonthReportState,
} from "@/lib/missions/home"
import { phaseOfDay } from "@/lib/missions/mission-view"
import { monthBounds } from "@/lib/missions/phases"

// Marque du pluriel d'un nom et de son adjectif : « 2 points ouverts », « 1 relevé manquant ».
const s = (count: number): string => (count > 1 ? "s" : "")

function rhythmOf(mission: HomeMission): string | null {
  const parts = [
    mission.role,
    mission.daysPerWeek === null ? null : `${formatDayCount(mission.daysPerWeek)} j / semaine`,
    mission.workMode === null ? null : WORK_MODE_LABELS[mission.workMode],
  ].filter((part) => part !== null)
  return parts.length === 0 ? null : parts.join(" · ")
}

function reportStateText(state: MonthReportState): ReactNode {
  switch (state.kind) {
    case "to_create":
      return "à créer"
    case "sent":
      return `envoyé le ${formatDateOnly(state.sentAt)}`
    case "draft":
      return (
        <>
          brouillon
          {state.missing > 0 && (
            <span className="text-warning">
              {` · ${state.missing} relevé${s(state.missing)} manquant${s(state.missing)}`}
            </span>
          )}
        </>
      )
    default:
      return assertNever(state)
  }
}

function ReportLine({ mission, today }: { mission: HomeMission; today: Date }) {
  const month = monthBounds(today).startDate
  const state = monthReportState(mission, month)
  if (state === null) return null
  return (
    <li className="flex items-center gap-1.5">
      <CalendarCheck aria-hidden className="size-3.5 shrink-0" />
      <span>
        {`CRA ${formatMonth(month)} : `}
        {reportStateText(state)}
      </span>
    </li>
  )
}

interface Props {
  mission: HomeMission
  today: Date
  // Vrai quand le client a plusieurs missions en cours : le titre les distingue.
  showTitle: boolean
}

export function MissionCard({ mission, today, showTitle }: Props) {
  const { company, via } = mission
  const rhythm = rhythmOf(mission)
  const phase = phaseOfDay(mission.phases, today)

  return (
    <Link
      href={missionPagePath(company.id, mission.opportunityId)}
      data-slot="mission-card"
      className="group/mission block rounded-xl"
    >
      <Card className="h-full transition-colors group-hover/mission:ring-primary">
        <CardContent className="flex flex-col gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <CompanyLogoTile logoFilename={company.logoFilename} size="md" />
            <TruncateTooltip className="min-w-0 font-medium">{company.name}</TruncateTooltip>
            {via !== null && <Badge variant="secondary">{via}</Badge>}
          </div>
          {(rhythm !== null || showTitle) && (
            <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
              {rhythm !== null && <TruncateTooltip>{rhythm}</TruncateTooltip>}
              {showTitle && <TruncateTooltip>{mission.title}</TruncateTooltip>}
            </div>
          )}
          {phase === null ? (
            <p className="text-sm text-muted-foreground">Aucune phase en cours</p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                <span className="flex items-center gap-1.5">
                  <StatusDot tone="success" />
                  {phase.label}
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  {`${formatDateOnly(phase.startDate)} → ${formatDateOnly(phase.endDate)}`}
                </span>
              </div>
              <Progress
                value={progressPercent(phase.consumedDays, phase.soldDays)}
                aria-label={`Jours consommés de ${phase.label}`}
              />
              <span className="text-xs text-muted-foreground tabular-nums">
                {`${formatDayCount(phase.consumedDays)} / ${formatDayCount(phase.soldDays)} j consommés`}
              </span>
            </div>
          )}
          <Separator />
          <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="flex items-center gap-1.5">
                <CircleDashed aria-hidden className="size-3.5 shrink-0" />
                {`${mission.inProgressWorkstreams} chantier${s(mission.inProgressWorkstreams)} en cours`}
              </span>
              {mission.openPoints > 0 && (
                <span className="flex items-center gap-1.5 text-warning">
                  <CircleAlert aria-hidden className="size-3.5 shrink-0" />
                  {`${mission.openPoints} point${s(mission.openPoints)} ouvert${s(mission.openPoints)}`}
                </span>
              )}
            </li>
            <ReportLine mission={mission} today={today} />
          </ul>
        </CardContent>
      </Card>
    </Link>
  )
}
