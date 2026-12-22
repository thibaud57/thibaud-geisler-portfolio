import { notFound } from "next/navigation"

import { PageRecordPublisher } from "@/components/features/admin/detail/page-record"
import { EngagementJournalForm } from "@/components/features/admin/engagements/EngagementJournalForm"
import { AdminFormContent, AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { ADMIN_HISTORY_PATH, engagementPagePath } from "@/lib/admin/routes"
import { engagementSubject, ENGAGEMENT_FIELD_LABELS, HISTORY_PAGE } from "@/lib/crm/engagements"
import { getCurrentUser } from "@/lib/get-current-user"
import { opportunityIdSchema } from "@/lib/ids"
import { findEngagementForAdmin } from "@/server/queries/engagements"

const JOURNAL_PAGE_SKELETON: readonly string[] = ["h-4", "h-14", "h-96"]

async function EditJournalSection({ rawId, now }: { rawId: string; now: Date }) {
  const id = opportunityIdSchema.safeParse(rawId)
  if (!id.success) notFound()
  const engagement = await findEngagementForAdmin(id.data, now)
  if (engagement === null) notFound()
  const { company } = engagement

  return (
    <AdminFormContent
      breadcrumb={[
        { label: HISTORY_PAGE.title, href: ADMIN_HISTORY_PATH },
        { label: engagementSubject(engagement), href: engagementPagePath(engagement.id) },
        { label: ENGAGEMENT_FIELD_LABELS.journal },
      ]}
    >
      <PageRecordPublisher id={engagement.id} entity="engagement-journal" />
      <EngagementJournalForm
        engagement={{
          id: engagement.id,
          title: engagement.title,
          role: engagement.role,
          contract: engagement.contract,
          period: engagement.period,
          daysPerWeek: engagement.daysPerWeek,
          workMode: engagement.workMode,
          onSiteDays: engagement.onSiteDays,
          journalFields: engagement.journalFields,
          version: engagement.version,
          company: company && { name: company.name },
        }}
      />
    </AdminFormContent>
  )
}

export default async function EditEngagementJournalPage({
  params,
}: PageProps<"/admin/historique/[id]/modifier">) {
  await getCurrentUser()
  const now = new Date()
  const { id } = await params

  return (
    <AdminFormPage skeleton={JOURNAL_PAGE_SKELETON}>
      <EditJournalSection rawId={id} now={now} />
    </AdminFormPage>
  )
}
