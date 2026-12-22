import { PageRecordPublisher } from "@/components/features/admin/detail/page-record"
import { EngagementEditor } from "@/components/features/admin/engagements/EngagementEditor"
import { EngagementFacts } from "@/components/features/admin/engagements/EngagementFacts"
import { EngagementLinksCard } from "@/components/features/admin/engagements/EngagementLinksCard"
import type { EngagementPageData } from "@/server/queries/engagements"

export function EngagementPage({ engagement }: { engagement: EngagementPageData }) {
  return (
    <>
      <PageRecordPublisher id={engagement.id} entity="engagement-journal" />
      <EngagementEditor
        engagement={engagement}
        facts={<EngagementFacts engagement={engagement} />}
        links={<EngagementLinksCard engagement={engagement} />}
      />
    </>
  )
}
