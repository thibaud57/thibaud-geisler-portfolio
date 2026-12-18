"use client"

import { DatedNotesBlock } from "@/components/features/admin/display/DatedNotesBlock"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ENGAGEMENT_GONE_TOAST } from "@/lib/admin/toasts"
import { ENGAGEMENT_FIELD_LABELS as LABELS } from "@/lib/crm/engagements"
import type { OpportunityId } from "@/lib/ids"
import {
  addEngagementNoteAction,
  deleteEngagementNoteAction,
  updateEngagementNoteAction,
} from "@/server/actions/engagements"
import type { EngagementPageData } from "@/server/queries/engagements"

interface Props {
  opportunityId: OpportunityId
  notes: EngagementPageData["notes"]
}

export function EngagementNotesCard({ opportunityId, notes }: Props) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{LABELS.notes}</CardTitle>
      </CardHeader>
      <CardContent>
        <DatedNotesBlock
          notes={notes}
          addAction={addEngagementNoteAction.bind(null, opportunityId)}
          updateAction={(id) => updateEngagementNoteAction.bind(null, id)}
          deleteAction={deleteEngagementNoteAction}
          parentGone={{ code: "engagement_not_found", toast: ENGAGEMENT_GONE_TOAST }}
        />
      </CardContent>
    </Card>
  )
}
