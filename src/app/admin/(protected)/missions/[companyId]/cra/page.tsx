import { ActivityReportsCard } from "@/components/features/admin/missions/cra/ActivityReportsCard"
import { MissionHeader } from "@/components/features/admin/missions/MissionHeader"
import { MissionJobButtons } from "@/components/features/admin/missions/MissionJobButtons"
import { PageRecordPublisher } from "@/components/features/admin/detail/page-record"
import { AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { missionReportsPath } from "@/lib/admin/routes"
import { firstParam } from "@/lib/admin/search-params"
import { zonedToday } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { missionHeaderProps } from "@/lib/missions/mission-view"
import { missionPeriod } from "@/lib/missions/missions"
import { loadMissionPage } from "@/server/missions/mission-page"
import { findInvoiceFormContextForAdmin } from "@/server/queries/comptabilite"
import { findRecipientCandidatesForAdmin } from "@/server/queries/missions"
import { findWorkstreamItemsInPeriod } from "@/server/queries/workstreams"

const ACTIVITY_REPORTS_PAGE_SKELETON: readonly string[] = ["h-12", "h-64"]

async function ActivityReportsSection({
  companyId,
  missionParam,
  now,
}: {
  companyId: string
  missionParam: string | undefined
  now: Date
}) {
  const [page, invoiceFormContext] = await Promise.all([
    loadMissionPage(companyId, missionParam, now),
    findInvoiceFormContextForAdmin(now),
  ])
  const { mission } = page
  const today = zonedToday(now)
  const period = missionPeriod(mission)
  // Dépendent de la mission choisie par `loadMissionPage` : lus après elle.
  const [candidates, periodItems] = await Promise.all([
    findRecipientCandidatesForAdmin(mission.id),
    period === null ? Promise.resolve([]) : findWorkstreamItemsInPeriod(mission.id, period),
  ])

  return (
    <div className="flex flex-col gap-4">
      <PageRecordPublisher id={mission.id} entity="mission" />
      <MissionHeader
        {...missionHeaderProps(page, (id) => missionReportsPath(page.client.id, id))}
        actions={
          <MissionJobButtons
            key={mission.id}
            mission={mission}
            clientName={page.client.name}
            today={today}
          />
        }
      />
      <ActivityReportsCard
        clientName={page.client.name}
        mission={mission}
        candidates={candidates}
        periodItems={periodItems}
        invoiceFormContext={invoiceFormContext}
      />
    </div>
  )
}

export default async function ActivityReportsPage({
  params,
  searchParams,
}: PageProps<"/admin/missions/[companyId]/cra">) {
  await getCurrentUser()
  const now = new Date()
  const [{ companyId }, { mission }] = await Promise.all([params, searchParams])

  return (
    <AdminFormPage skeleton={ACTIVITY_REPORTS_PAGE_SKELETON}>
      <ActivityReportsSection companyId={companyId} missionParam={firstParam(mission)} now={now} />
    </AdminFormPage>
  )
}
