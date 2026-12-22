import {
  FactCard,
  FactGrid,
  RhythmValue,
  StackedValue,
  TextValue,
} from "@/components/features/admin/display/FactCard"
import { CONTRACT_STATUS_LABELS } from "@/lib/contract-terms"
import { engagementRoleLines, ENGAGEMENT_FIELD_LABELS } from "@/lib/crm/engagements"
import { OPPORTUNITY_FIELD_LABELS as LABELS } from "@/lib/crm/opportunities"
import { ZONE_LABELS } from "@/lib/crm/zones"
import type { EngagementPageData } from "@/server/queries/engagements"

export function EngagementFacts({ engagement }: { engagement: EngagementPageData }) {
  return (
    <FactGrid>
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
        <RhythmValue
          daysPerWeek={engagement.daysPerWeek}
          workMode={engagement.workMode}
          onSiteDays={engagement.onSiteDays}
        />
      </FactCard>
      <FactCard label={LABELS.zone}>
        <TextValue>{engagement.zone === null ? null : ZONE_LABELS[engagement.zone]}</TextValue>
      </FactCard>
    </FactGrid>
  )
}
