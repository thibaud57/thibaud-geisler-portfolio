"use client"

import { useMemo, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowUpRight } from "lucide-react"

import { AdminMonthCalendar } from "@/components/features/admin/display/AdminMonthCalendar"
import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { channelBadge } from "@/components/features/admin/prospecting-actions/action-detail"
import { useProspectingActionDetail } from "@/components/features/admin/prospecting-actions/use-prospecting-action-detail"
import type { CalendarEvent } from "@/components/reui/event-calendar/event-calendar-types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { StatusDot } from "@/components/ui/status-dot"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { detailHref } from "@/lib/admin/detail-links"
import { ADMIN_INTERVIEWS_PATH, ADMIN_PROSPECTING_ACTIONS_PATH } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import { ACTION_CALENDAR_I18N, actionEvents } from "@/lib/crm/action-calendar"
import { dueLabel, interviewEvents, overdueDays, todayActionsOf } from "@/lib/crm/home"
import { personDisplayName } from "@/lib/crm/persons"
import type { MissionEvent } from "@/lib/missions/home"
import { COUNTER_BADGE_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"
import type { AdminInterview } from "@/server/queries/interviews"
import type { PersonOption } from "@/server/queries/persons"
import type { AdminProspectingAction } from "@/server/queries/prospecting-actions"

type HomeEvent = CalendarEvent<
  | { kind: "action"; action: AdminProspectingAction }
  | { kind: "interview"; id: string }
  | NonNullable<MissionEvent["data"]>
>

const READ_ONLY = { drag: false, resize: false, selectSlot: false } as const

interface Props {
  now: Date
  actions: readonly AdminProspectingAction[]
  interviews: readonly AdminInterview[]
  personOptions: readonly PersonOption[]
  missions: ReactNode
  missionEvents: readonly MissionEvent[]
}

export function HomeBoard({
  now,
  actions,
  interviews,
  personOptions,
  missions,
  missionEvents,
}: Props) {
  const router = useRouter()
  // Une seule vue détail pour la card et le calendrier : deux instances ouvriraient la même fiche deux fois.
  const { openDetail, dialogs } = useProspectingActionDetail({ actions, personOptions })
  const todayActions = useMemo(() => todayActionsOf(actions, now), [actions, now])

  const events = useMemo<HomeEvent[]>(
    () => [
      ...actionEvents(actions).flatMap((event) =>
        event.data ? [{ ...event, data: { kind: "action" as const, action: event.data } }] : [],
      ),
      ...interviewEvents(interviews),
      ...missionEvents,
    ],
    [actions, interviews, missionEvents],
  )

  return (
    <>
      <Card>
        <CardHeading
          title={
            <span className="flex items-center gap-2">
              <ArrowUpRight aria-hidden className="size-4 text-primary" />
              Actions du jour
              <Badge variant="secondary" className={COUNTER_BADGE_CLASS}>
                {todayActions.length}
              </Badge>
            </span>
          }
          description="À faire aujourd'hui ou en retard."
          action={
            <Button variant="ghost" size="sm" asChild>
              <Link href={`${ADMIN_PROSPECTING_ACTIONS_PATH}/a-faire`}>Voir tout</Link>
            </Button>
          }
        />
        <CardContent>
          {todayActions.length === 0 ? (
            <EmptyNote>Rien à faire aujourd&apos;hui.</EmptyNote>
          ) : (
            <ul className="flex flex-col">
              {todayActions.map((action) => {
                const days = overdueDays(action.occurredAt, now)
                const company = action.person.company
                return (
                  <li key={action.id}>
                    <button
                      type="button"
                      onClick={() => {
                        openDetail(action)
                      }}
                      className="-mx-2 flex w-[calc(100%+(--spacing(4)))] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-muted"
                    >
                      <CompanyLogoTile logoFilename={company?.logoFilename ?? null} size="sm" />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <TruncateTooltip className="text-sm font-medium">
                          {action.title}
                        </TruncateTooltip>
                        <TruncateTooltip className="text-xs text-muted-foreground">
                          {[personDisplayName(action.person), company?.name]
                            .filter(Boolean)
                            .join(" · ")}
                        </TruncateTooltip>
                      </span>
                      {channelBadge(action)}
                      <span
                        className={cn(
                          "flex shrink-0 items-center gap-1.5 text-xs tabular-nums",
                          days === 0 ? "text-warning" : "text-destructive",
                        )}
                      >
                        <StatusDot tone={days === 0 ? "warning" : "destructive"} />
                        {dueLabel(days)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {missions}

      <AdminMonthCalendar
        events={events}
        onEventClick={(occurrence) => {
          const data = occurrence.event.data
          if (data === undefined) return
          switch (data.kind) {
            case "action":
              openDetail(data.action)
              break
            case "interview":
              router.push(detailHref(ADMIN_INTERVIEWS_PATH, data.id))
              break
            case "mission":
              router.push(data.href)
              break
            default:
              assertNever(data)
          }
        }}
        i18n={ACTION_CALENDAR_I18N}
        interactions={READ_ONLY}
        className="h-160"
      />
      {dialogs}
    </>
  )
}
