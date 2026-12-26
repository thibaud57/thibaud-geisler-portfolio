import type { OpenDevRun } from "@/components/features/admin/agents/DevRunThread"
import { devAuditPagePath } from "@/lib/admin/routes"
import type { ActiveAuditRun } from "@/lib/agent-jobs/active-runs"
import { joinParts, launchedFromText } from "@/lib/agent-jobs/jobs"
import {
  auditNameOf,
  AUDIT_RUN_LABEL,
  AUDIT_STATUS_TEXTS,
  AUDIT_STOP_TEXTS,
} from "@/lib/dev/audits"
import { DEV_RUN_ICONS } from "@/lib/dev/card-runs"
import type { AuditRunRow } from "@/server/queries/dev-audits"

/** Ce que le panneau des runs et les écrans d'audit savent tous d'un run. */
export type AuditRunRef = Pick<ActiveAuditRun, "runId" | "audit">

export const auditRunRefOf = ({ runId, id, kind, project }: AuditRunRow): AuditRunRef => ({
  runId,
  audit: { id, kind, projectId: project.id, projectName: project.name },
})

export function auditThreadOf({
  runId,
  audit: { id, kind, projectName },
}: AuditRunRef): OpenDevRun {
  return {
    runId,
    name: joinParts(AUDIT_RUN_LABEL, projectName),
    icon: DEV_RUN_ICONS.AUDIT,
    origin: {
      label: launchedFromText("Audits", auditNameOf(kind, projectName)),
      href: devAuditPagePath(id),
    },
    links: [],
    stopTexts: AUDIT_STOP_TEXTS,
    statusTexts: AUDIT_STATUS_TEXTS,
  }
}
