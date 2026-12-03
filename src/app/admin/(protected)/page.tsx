import { Suspense } from "react"

import { HomeBoard } from "@/components/features/admin/home/HomeBoard"
import { AdminPageShell } from "@/components/layout/admin/AdminPageShell"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { StackedSkeleton } from "@/components/ui/stacked-skeleton"
import { formatLongDate, formatYear } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { capitalize } from "@/lib/text"
import { findAllInterviewsForAdmin } from "@/server/queries/interviews"
import { findPersonOptionsWithLeadRole } from "@/server/queries/persons"
import { findAllProspectingActionsForAdmin } from "@/server/queries/prospecting-actions"

// Emplacement réservé : la feature Missions n'est pas livrée.
function MissionsPlaceholder({ now }: { now: Date }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-sans text-lg font-semibold tracking-tight">
        Suivi mission - {formatYear(now)}
      </h2>
      <EmptyNote>Arrive avec la gestion des missions.</EmptyNote>
    </section>
  )
}

async function HomeSection({ now }: { now: Date }) {
  const [actions, interviews, personOptions] = await Promise.all([
    findAllProspectingActionsForAdmin(),
    findAllInterviewsForAdmin(),
    findPersonOptionsWithLeadRole(),
  ])
  return (
    <HomeBoard
      now={now}
      actions={actions}
      interviews={interviews}
      personOptions={personOptions}
      missions={<MissionsPlaceholder now={now} />}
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
      <Suspense fallback={<StackedSkeleton heights={["h-48", "h-24", "h-160"]} />}>
        <HomeSection now={now} />
      </Suspense>
    </AdminPageShell>
  )
}
