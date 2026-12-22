import { notFound } from "next/navigation"

import { EngagementPage } from "@/components/features/admin/engagements/EngagementPage"
import { AdminFormContent, AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { ADMIN_HISTORY_PATH } from "@/lib/admin/routes"
import { engagementSubject, HISTORY_PAGE } from "@/lib/crm/engagements"
import { getCurrentUser } from "@/lib/get-current-user"
import { opportunityIdSchema } from "@/lib/ids"
import { findEngagementForAdmin } from "@/server/queries/engagements"

const ENGAGEMENT_PAGE_SKELETON: readonly string[] = ["h-4", "h-12", "h-16", "h-64", "h-32", "h-32"]

async function EngagementSection({ rawId, now }: { rawId: string; now: Date }) {
  const id = opportunityIdSchema.safeParse(rawId)
  if (!id.success) notFound()
  const engagement = await findEngagementForAdmin(id.data, now)
  if (engagement === null) notFound()

  return (
    <AdminFormContent
      breadcrumb={[
        { label: HISTORY_PAGE.title, href: ADMIN_HISTORY_PATH },
        { label: engagementSubject(engagement) },
      ]}
    >
      <EngagementPage engagement={engagement} />
    </AdminFormContent>
  )
}

export default async function AdminEngagementPage({ params }: PageProps<"/admin/historique/[id]">) {
  await getCurrentUser()
  const now = new Date()
  const { id } = await params

  return (
    <AdminFormPage skeleton={ENGAGEMENT_PAGE_SKELETON}>
      <EngagementSection rawId={id} now={now} />
    </AdminFormPage>
  )
}
