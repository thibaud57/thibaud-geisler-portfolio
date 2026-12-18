import { Pencil } from "lucide-react"

import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { DeleteEngagementJournalDialog } from "@/components/features/admin/engagements/DeleteEngagementJournalDialog"
import { journalTargetOf } from "@/components/features/admin/engagements/engagement-journal-target"
import { EngagementJournalFormDialog } from "@/components/features/admin/engagements/EngagementJournalFormDialog"
import { CompactLabel, PHONE_COMPACT_BUTTONS } from "@/components/layout/admin/AdminPageShell"
import { MarkdownContent } from "@/components/markdown/MarkdownContent"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { ENGAGEMENT_FIELD_LABELS as LABELS, JOURNAL_EMPTY_LABEL } from "@/lib/crm/engagements"
import { cn } from "@/lib/utils"
import type { EngagementPageData } from "@/server/queries/engagements"

export function EngagementJournalCard({ engagement }: { engagement: EngagementPageData }) {
  const { details } = engagement.journalFields
  const target = journalTargetOf(engagement)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{LABELS.journal}</CardTitle>
        <CardDescription>Bilan personnel de l&apos;expérience, privé.</CardDescription>
        <CardAction className={cn("flex items-center gap-2", PHONE_COMPACT_BUTTONS)}>
          <EngagementJournalFormDialog
            engagement={target}
            trigger={
              <Button type="button" variant="outline" size="sm">
                <Pencil aria-hidden data-icon="inline-start" />
                <CompactLabel>Modifier</CompactLabel>
              </Button>
            }
          />
          <DeleteEngagementJournalDialog engagement={target} variant="card" />
        </CardAction>
      </CardHeader>
      <CardContent>
        {details === null || engagement.journal === "to_write" ? (
          <EmptyNote>{JOURNAL_EMPTY_LABEL}</EmptyNote>
        ) : (
          <MarkdownContent markdown={details} variant="admin" />
        )}
      </CardContent>
    </Card>
  )
}
