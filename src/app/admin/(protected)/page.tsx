import { Suspense } from "react"

import { HomeBoard } from "@/components/features/admin/home/HomeBoard"
import {
  MissionsSection,
  MissionsSectionSkeleton,
} from "@/components/features/admin/home/MissionsSection"
import { AdminPageShell } from "@/components/layout/admin/AdminPageShell"
import { StackedSkeleton } from "@/components/ui/stacked-skeleton"
import { formatLongDate, formatYear, zonedToday } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { missionAgendaEvents } from "@/lib/missions/home"
import { capitalize } from "@/lib/text"
import { findAllInterviewsForAdmin } from "@/server/queries/interviews"
import { findHomeMissionsForAdmin } from "@/server/queries/missions"
import { findPersonOptionsWithLeadRole } from "@/server/queries/persons"
import { findAllProspectingActionsForAdmin } from "@/server/queries/prospecting-actions"

async function HomeSection({ now }: { now: Date }) {
  const [actions, interviews, personOptions, missions] = await Promise.all([
    findAllProspectingActionsForAdmin(),
    findAllInterviewsForAdmin(),
    findPersonOptionsWithLeadRole(),
    findHomeMissionsForAdmin(now),
  ])
  return (
    <HomeBoard
      now={now}
      actions={actions}
      interviews={interviews}
      personOptions={personOptions}
      missions={
        <MissionsSection
          year={formatYear(now)}
          missions={missions.filter((mission) => mission.ongoing)}
          today={zonedToday(now)}
        />
      }
      missionEvents={missionAgendaEvents(missions)}
    />
  )
}

export default async function AdminHomePage() {
  // Next rend la page en parallèle de son layout : sans cette garde, son payload RSC part au
  // client même quand celle du layout lève unauthorized()
  const user = await getCurrentUser()
  const now = new Date()
  // Le nom vient du compte Google, saisi parfois tout en minuscules.
  const firstName = user.name.trim().split(/\s+/)[0] ?? ""

  return (
    <AdminPageShell
      title={firstName ? `Bonjour ${capitalize(firstName)}` : "Bonjour"}
      subtitle={formatLongDate(now)}
      className="gap-6"
    >
      <Suspense
        fallback={
          <>
            <StackedSkeleton heights={["h-48"]} />
            <MissionsSectionSkeleton year={formatYear(now)} />
            <StackedSkeleton heights={["h-160"]} />
          </>
        }
      >
        <HomeSection now={now} />
      </Suspense>
    </AdminPageShell>
  )
}
