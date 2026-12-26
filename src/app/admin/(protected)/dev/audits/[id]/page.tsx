import { notFound } from "next/navigation"

import { AuditPage } from "@/components/features/admin/dev/audits/AuditPage"
import { AdminFormContent, AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { ADMIN_DEV_AUDITS_PATH } from "@/lib/admin/routes"
import { AUDIT_NAMES } from "@/lib/dev/audits"
import { getCurrentUser } from "@/lib/get-current-user"
import { devAuditIdSchema } from "@/lib/ids"
import { findSyncedDevAudit } from "@/server/dev/dev-runs"

const AUDIT_PAGE_SKELETON: readonly string[] = ["h-4", "h-12", "h-64", "h-32"]

async function AuditSection({ rawId }: { rawId: string }) {
  const id = devAuditIdSchema.safeParse(rawId)
  if (!id.success) notFound()
  const page = await findSyncedDevAudit(id.data)
  if (page === null) notFound()

  return (
    <AdminFormContent
      breadcrumb={[
        { label: "Audits", href: ADMIN_DEV_AUDITS_PATH },
        { label: AUDIT_NAMES[page.audit.kind] },
      ]}
    >
      <AuditPage {...page} />
    </AdminFormContent>
  )
}

export default async function AdminDevAuditPage({ params }: PageProps<"/admin/dev/audits/[id]">) {
  await getCurrentUser()
  const { id } = await params

  return (
    <AdminFormPage skeleton={AUDIT_PAGE_SKELETON}>
      <AuditSection rawId={id} />
    </AdminFormPage>
  )
}
