import { notFound } from "next/navigation"

import { SpecSessionPage } from "@/components/features/admin/dev/specs/SpecSessionPage"
import { AdminFormContent, AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { ADMIN_DEV_SPECS_PATH } from "@/lib/admin/routes"
import { SPEC_SESSIONS_PAGE } from "@/lib/dev/spec-sessions"
import { getCurrentUser } from "@/lib/get-current-user"
import { devSpecSessionIdSchema } from "@/lib/ids"
import { findSyncedDevSpecSession } from "@/server/dev/dev-runs"

const SESSION_PAGE_SKELETON: readonly string[] = ["h-4", "h-12", "h-130", "h-32"]

async function SessionSection({ rawId }: { rawId: string }) {
  const id = devSpecSessionIdSchema.safeParse(rawId)
  if (!id.success) notFound()
  const page = await findSyncedDevSpecSession(id.data)
  if (page === null) notFound()

  return (
    <AdminFormContent
      breadcrumb={[
        { label: SPEC_SESSIONS_PAGE.title, href: ADMIN_DEV_SPECS_PATH },
        { label: page.session.title },
      ]}
    >
      <SpecSessionPage {...page} />
    </AdminFormContent>
  )
}

export default async function AdminDevSpecSessionPage({
  params,
}: PageProps<"/admin/dev/specs/[id]">) {
  await getCurrentUser()
  const { id } = await params

  return (
    <AdminFormPage skeleton={SESSION_PAGE_SKELETON}>
      <SessionSection rawId={id} />
    </AdminFormPage>
  )
}
