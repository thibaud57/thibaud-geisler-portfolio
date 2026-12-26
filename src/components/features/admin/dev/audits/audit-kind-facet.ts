import { enumFacet } from "@/components/features/admin/table/table-cells"
import {
  AUDIT_FIELD_LABELS,
  AUDIT_KIND_LABELS,
  DEV_AUDIT_KINDS,
  type DevAuditKind,
} from "@/lib/dev/audits"

export const auditKindFacet = <T>(kindOf: (row: T) => DevAuditKind) =>
  enumFacet("kind", AUDIT_FIELD_LABELS.kind, DEV_AUDIT_KINDS, AUDIT_KIND_LABELS, kindOf)
