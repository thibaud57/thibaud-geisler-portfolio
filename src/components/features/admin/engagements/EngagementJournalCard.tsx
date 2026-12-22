import { Pencil } from "lucide-react"
import Link from "next/link"

import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { DeleteEngagementJournalDialog } from "@/components/features/admin/engagements/DeleteEngagementJournalDialog"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { MarkdownContent } from "@/components/markdown/MarkdownContent"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { engagementJournalEditPath } from "@/lib/admin/routes"
import { ENGAGEMENT_FIELD_LABELS as LABELS, JOURNAL_EMPTY_LABEL } from "@/lib/crm/engagements"
import type { EngagementPageData } from "@/server/queries/engagements"

export function EngagementJournalCard({ engagement }: { engagement: EngagementPageData }) {
  const { id, title, journal, company } = engagement
  const { details } = engagement.journalFields

  return (
    <Card>
      <CardHeading
        title={LABELS.journal}
        description="Bilan personnel de l'expérience, privé."
        action={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href={engagementJournalEditPath(id)}>
                <Pencil aria-hidden data-icon="inline-start" />
                <CompactLabel>Modifier</CompactLabel>
              </Link>
            </Button>
            <DeleteEngagementJournalDialog
              // Le seul nécessaire : la fiche est un composant serveur, la confirmation un composant client.
              engagement={{ id, title, journal, company: company && { name: company.name } }}
              variant="card"
            />
          </>
        }
      />
      <CardContent>
        {details === null || journal !== "written" ? (
          <EmptyNote>{JOURNAL_EMPTY_LABEL}</EmptyNote>
        ) : (
          <MarkdownContent markdown={details} variant="admin" />
        )}
      </CardContent>
    </Card>
  )
}
