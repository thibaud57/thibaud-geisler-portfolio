"use client"

import { useMemo, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowUpRight } from "lucide-react"

import { AdminMonthCalendar } from "@/components/features/admin/display/AdminMonthCalendar"
import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { channelBadge } from "@/components/features/admin/prospecting-actions/action-detail"
import { useProspectingActionDetail } from "@/components/features/admin/prospecting-actions/use-prospecting-action-detail"
import type { CalendarEvent } from "@/components/reui/event-calendar/event-calendar-types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { detailHref } from "@/lib/admin/detail-links"
import { ADMIN_INTERVIEWS_PATH } from "@/lib/admin/routes"
import { ACTION_CALENDAR_I18N, actionEvents } from "@/lib/crm/action-calendar"
import { dueLabel, interviewEvents, overdueDays } from "@/lib/crm/home"
import { personDisplayName } from "@/lib/crm/persons"
import { cn } from "@/lib/utils"
import type { AdminInterview } from "@/server/queries/interviews"
import type { PersonOption } from "@/server/queries/persons"
import type { AdminProspectingAction } from "@/server/queries/prospecting-actions"

type HomeEvent = CalendarEvent<
  { kind: "action"; action: AdminProspectingAction } | { kind: "interview"; id: string }
>

const READ_ONLY = { drag: false, resize: false, selectSlot: false } as const

interface Props {
  now: Date
  todayActions: readonly AdminProspectingAction[]
  actions: readonly AdminProspectingAction[]
  interviews: readonly AdminInterview[]
  personOptions: readonly PersonOption[]
  missions: ReactNode
}

export function HomeBoard({
  now,
  todayActions,
  actions,
  interviews,
  personOptions,
  missions,
}: Props) {
  const router = useRouter()
  // Une seule vue détail pour la card et le calendrier : deux instances ouvriraient la même fiche deux fois.
  const { openDetail, dialogs } = useProspectingActionDetail({ actions, personOptions })

  const events = useMemo<HomeEvent[]>(
    () => [
      ...actionEvents(actions).flatMap((event) =>
        event.data
          ? [{ ...event, draggable: false, data: { kind: "action" as const, action: event.data } }]
          : [],
      ),
      ...interviewEvents(interviews).map((event) => ({
        ...event,
        data: { kind: "interview" as const, id: event.id },
      })),
    ],
    [actions, interviews],
  )

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ArrowUpRight aria-hidden className="size-4 text-primary" />
            <CardTitle>Actions du jour</CardTitle>
            <Badge variant="secondary">{todayActions.length}</Badge>
            <Button variant="ghost" size="sm" className="ml-auto" asChild>
              <Link href="/admin/actions-prospection/a-faire">Voir tout</Link>
            </Button>
          </div>
          <CardDescription>
            Actions de prospection à faire aujourd&apos;hui ou en retard, la plus urgente en
            premier.
          </CardDescription>
        </CardHeader>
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
                        <span aria-hidden className="size-1.5 rounded-full bg-current" />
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
          if (data?.kind === "action") openDetail(data.action)
          if (data?.kind === "interview") router.push(detailHref(ADMIN_INTERVIEWS_PATH, data.id))
        }}
        i18n={ACTION_CALENDAR_I18N}
        interactions={READ_ONLY}
        className="h-160"
      />
      {dialogs}
    </>
  )
}
