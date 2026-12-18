import {
  FactCard,
  RhythmValue,
  StackedValue,
  TextValue,
} from "@/components/features/admin/display/FactCard"
import { CONTRACT_STATUS_LABELS } from "@/lib/contract-terms"
import { engagementRoleLines, ENGAGEMENT_FIELD_LABELS } from "@/lib/crm/engagements"
import { OPPORTUNITY_FIELD_LABELS as LABELS } from "@/lib/crm/opportunities"
import type { EngagementPageData } from "@/server/queries/engagements"

export function EngagementFacts({ engagement }: { engagement: EngagementPageData }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">
      <FactCard label={LABELS.role}>
        <StackedValue lines={engagementRoleLines(engagement)} />
      </FactCard>
      <FactCard label={ENGAGEMENT_FIELD_LABELS.period}>
        <StackedValue lines={engagement.periodLines} />
      </FactCard>
      <FactCard label={LABELS.contract}>
        <TextValue>
          {engagement.contract === null ? null : CONTRACT_STATUS_LABELS[engagement.contract]}
        </TextValue>
      </FactCard>
      <FactCard label={LABELS.rhythm}>
        <RhythmValue rhythm={engagement.rhythm} workMode={engagement.workMode} />
      </FactCard>
    </div>
  )
}
