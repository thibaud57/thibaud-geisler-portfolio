import { ContractDocumentsCard } from "@/components/features/admin/missions/ContractDocumentsCard"
import { MissionFacts } from "@/components/features/admin/missions/MissionFacts"
import { MissionHeader } from "@/components/features/admin/missions/MissionHeader"
import { MissionJobButtons } from "@/components/features/admin/missions/MissionJobButtons"
import { MissionRecordPublisher } from "@/components/features/admin/missions/MissionRecordPublisher"
import { PhasesCard } from "@/components/features/admin/missions/PhasesCard"
import { WorkstreamsCard } from "@/components/features/admin/missions/workstreams/WorkstreamsCard"
import { AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { firstParam } from "@/lib/admin/search-params"
import { missionPagePath } from "@/lib/admin/routes"
import { zonedToday } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { rhythmLines } from "@/lib/crm/opportunities"
import {
  contractFactLabel,
  displayedDailyRate,
  missionHeaderProps,
  referencePhaseOf,
  viaLabel,
} from "@/lib/missions/mission-view"
import { proposedContractorIdOf } from "@/lib/missions/missions"
import { loadMissionPage } from "@/server/missions/mission-page"
import { findCompanyOptions } from "@/server/queries/companies"
import { findContractDocumentOptionsForAdmin } from "@/server/queries/missions"
import { findMissionWorkstreamDetailsForAdmin } from "@/server/queries/workstreams"

// En-tête, tuiles de faits, cards Phases, Chantiers et Pièces.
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
  const [page, documents, companies] = await Promise.all([
    loadMissionPage(companyId, missionParam, now),
    findContractDocumentOptionsForAdmin(),
    findCompanyOptions(),
  ])
  const today = zonedToday(now)
  const { mission } = page
  // Dépend de la mission choisie par `loadMissionPage` : lu après elle.
  const workstreams = await findMissionWorkstreamDetailsForAdmin(mission.id)

  return (
    <div className="flex flex-col gap-4">
      <MissionRecordPublisher opportunityId={mission.id} />
      <MissionHeader
        {...missionHeaderProps(page, (id) => missionPagePath(page.client.id, id), today)}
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
        dailyRate={displayedDailyRate(mission.phases, mission.dailyRate, today)}
        rhythm={rhythmLines(mission.daysPerWeek, mission.onSiteDays)}
        workMode={mission.workMode}
        contract={contractFactLabel(referencePhaseOf(mission.phases, today), mission.documents)}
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
