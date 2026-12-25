"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { DEV_AUDIT_UNDELETABLE_TOAST } from "@/lib/admin/toasts"
import { auditDeleteDescription, auditNameOf } from "@/lib/dev/audits"
import { isActiveRun } from "@/lib/dev/card-runs"
import { deleteAuditAction } from "@/server/actions/dev-audits"
import type { AuditRow } from "@/server/queries/dev-audits"

interface Props {
  audit: Pick<AuditRow, "id" | "status" | "kind" | "project" | "findingCount">
}

export function DeleteAuditDialog({ audit }: Props) {
  return (
    <ConfirmDeleteDialog
      name={auditNameOf(audit.kind, audit.project.name)}
      description={auditDeleteDescription(audit.findingCount)}
      denied={isActiveRun(audit) ? DEV_AUDIT_UNDELETABLE_TOAST : null}
      successMessage="Audit supprimé"
      denials={{ run_active: DEV_AUDIT_UNDELETABLE_TOAST }}
      onDelete={() => deleteAuditAction(audit.id)}
    />
  )
}
