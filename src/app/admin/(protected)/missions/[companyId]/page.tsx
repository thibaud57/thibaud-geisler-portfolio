import { ContractDocumentsCard } from "@/components/features/admin/missions/ContractDocumentsCard"
import { MissionFacts } from "@/components/features/admin/missions/MissionFacts"
import { MissionHeader } from "@/components/features/admin/missions/MissionHeader"
import { MissionJobButtons } from "@/components/features/admin/missions/MissionJobButtons"
import { PageRecordPublisher } from "@/components/features/admin/detail/page-record"
import { PhasesCard } from "@/components/features/admin/missions/PhasesCard"
import { WorkstreamsCard } from "@/components/features/admin/missions/workstreams/WorkstreamsCard"
import { AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { firstParam } from "@/lib/admin/search-params"
import { missionPagePath } from "@/lib/admin/routes"
import { zonedToday } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { engagementPeriodLines, followedPeriod, isEngagementOngoing } from "@/lib/crm/engagements"
import {
  displayedDailyRate,
  missionHeaderProps,
  phaseOfDay,
  viaLabel,
} from "@/lib/missions/mission-view"
import { proposedContractorIdOf } from "@/lib/missions/missions"
import { billedAmount } from "@/lib/missions/phases"
import { loadMissionPage } from "@/server/missions/mission-page"
import { findCompanyOptions } from "@/server/queries/companies"
import { findContractDocumentOptionsForAdmin } from "@/server/queries/missions"
import { findMissionWorkstreamDetailsForAdmin } from "@/server/queries/workstreams"

const MISSION_PAGE_SKELETON: readonly string[] = ["h-12", "h-16", "h-64", "h-64", "h-64"]

async function MissionSection({
  companyId,
  missionParam,
  now,
}: {
  companyId: string
  missionParam: string | undefined
  now: Date
}) {
  const pageRead = loadMissionPage(companyId, missionParam, now)
  // Les chantiers ne dépendent que de la mission : ils partent dès qu'elle est lue.
  const [page, documents, companies, workstreams] = await Promise.all([
    pageRead,
    findContractDocumentOptionsForAdmin(),
    findCompanyOptions(),
    pageRead.then(({ mission }) => findMissionWorkstreamDetailsForAdmin(mission.id)),
  ])
  const today = zonedToday(now)
  const { mission } = page
  const period = followedPeriod(mission)

  return (
    <div className="flex flex-col gap-4">
      <PageRecordPublisher id={mission.id} entity="mission" />
      <MissionHeader
        {...missionHeaderProps(page, (id) => missionPagePath(page.client.id, id))}
        actions={
          <MissionJobButtons
            key={mission.id}
            mission={mission}
            clientName={page.client.name}
            today={today}
          />
        }
      />
      <MissionFacts
        role={mission.role}
        phaseLabel={phaseOfDay(mission.phases, today)?.label ?? null}
        period={engagementPeriodLines(period, isEngagementOngoing(period, today), now)}
        dailyRate={displayedDailyRate(mission.phases, mission.dailyRate, today)}
        billed={billedAmount(mission.phases, mission.activityReports)}
        daysPerWeek={mission.daysPerWeek}
        workMode={mission.workMode}
        onSiteDays={mission.onSiteDays}
      />
      <PhasesCard
        clientName={page.client.name}
        opportunityId={mission.id}
        proposedContractorId={proposedContractorIdOf({
          clientId: mission.client?.id ?? null,
          intermediaryId: mission.intermediary?.id ?? null,
        })}
        phases={mission.phases}
        documents={documents}
        companies={companies}
      />
      <WorkstreamsCard
        clientName={page.client.name}
        via={viaLabel(mission)}
        opportunityId={mission.id}
        workstreams={workstreams}
      />
      <ContractDocumentsCard
        documents={mission.documents}
        phases={mission.phases}
        companies={companies.filter((company) => mission.companyIds.includes(company.id))}
      />
    </div>
  )
}

export default async function MissionPage({
  params,
  searchParams,
}: PageProps<"/admin/missions/[companyId]">) {
  await getCurrentUser()
  const now = new Date()
  const [{ companyId }, { mission }] = await Promise.all([params, searchParams])

  return (
    <AdminFormPage skeleton={MISSION_PAGE_SKELETON}>
      <MissionSection companyId={companyId} missionParam={firstParam(mission)} now={now} />
    </AdminFormPage>
  )
}
