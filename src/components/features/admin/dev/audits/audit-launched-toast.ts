import { toast } from "sonner"

import { DEV_AUDIT_LAUNCHED_TOAST } from "@/lib/admin/toasts"
import { auditNameOf, type DevAuditKind } from "@/lib/dev/audits"

/** Un audit parti, qu'il soit lancé par la modale ou relancé. */
export function toastAuditLaunched(kind: DevAuditKind, projectName: string | null): void {
  toast.success(DEV_AUDIT_LAUNCHED_TOAST, { description: auditNameOf(kind, projectName) })
}
