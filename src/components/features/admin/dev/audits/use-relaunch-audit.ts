import { useCallback } from "react"

import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"
import { toastAuditLaunched } from "@/components/features/admin/dev/audits/audit-launched-toast"
import type { AuditRunRef } from "@/components/features/admin/dev/audits/audit-thread"
import { useIdempotentLaunch } from "@/components/features/admin/agents/use-launch-job"
import type { IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { relaunchAuditAction } from "@/server/actions/dev-audits"

/** « Relancer » un audit : un nouveau run, sous une clé liée au run relancé. Rend l'audit créé, `null` sans lui. */
export function useRelaunchAudit(launchKeys: IdempotencyKeys) {
  const { refresh } = useActiveRuns()
  const launchOnce = useIdempotentLaunch(launchKeys)

  return useCallback(
    async ({ runId, audit: { projectId, kind, projectName } }: AuditRunRef) => {
      const launched = await launchOnce(
        // Une clé par projet rejouerait un vieux run après une relance dont la réponse s'est perdue.
        `relaunch:${runId}`,
        (key) => relaunchAuditAction(projectId, kind, key),
        () => {
          toastAuditLaunched(kind, projectName)
        },
      )
      // Même refusée : un audit a bougé depuis la lecture qui offrait « Relancer »
      refresh()
      return launched?.id ?? null
    },
    [launchOnce, refresh],
  )
}
