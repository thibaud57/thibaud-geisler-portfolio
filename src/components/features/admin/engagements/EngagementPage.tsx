import { PageRecordPublisher } from "@/components/features/admin/detail/page-record"
import {
  CompanyPageHeader,
  HeaderSubtitle,
} from "@/components/features/admin/display/CompanyPageHeader"
import { EngagementFacts } from "@/components/features/admin/engagements/EngagementFacts"
import { EngagementFollowUp } from "@/components/features/admin/engagements/EngagementFollowUp"
import { EngagementJournalCard } from "@/components/features/admin/engagements/EngagementJournalCard"
import { EngagementLinksCard } from "@/components/features/admin/engagements/EngagementLinksCard"
import { EngagementNotesCard } from "@/components/features/admin/engagements/EngagementNotesCard"
import { engagementSubject } from "@/lib/crm/engagements"
import { viaLabelOf } from "@/lib/missions/mission-view"
import type { EngagementPageData } from "@/server/queries/engagements"

export function EngagementPage({ engagement }: { engagement: EngagementPageData }) {
  const { company, ongoing, via } = engagement

  return (
    <div className="flex flex-col gap-4">
      <PageRecordPublisher id={engagement.id} entity="engagement-journal" />
      <CompanyPageHeader
        company={{
          name: engagementSubject(engagement),
          logoFilename: company?.logoFilename ?? null,
        }}
        // Sans entreprise, l'intitulé est déjà le titre de la page.
        subtitle={company === null ? null : <HeaderSubtitle>{engagement.title}</HeaderSubtitle>}
        ongoing={ongoing}
        via={viaLabelOf(via)}
      />
      <EngagementFacts engagement={engagement} />
      {engagement.followUp && engagement.missionHref ? (
        <EngagementFollowUp followUp={engagement.followUp} missionHref={engagement.missionHref} />
      ) : null}
      <EngagementJournalCard engagement={engagement} />
      <EngagementNotesCard opportunityId={engagement.id} notes={engagement.notes} />
      <EngagementLinksCard engagement={engagement} />
    </div>
  )
}
