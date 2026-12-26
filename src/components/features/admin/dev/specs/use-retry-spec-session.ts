import { useCallback } from "react"

import { useRetryRun } from "@/components/features/admin/agents/use-retry-run"
import type { ActiveSessionRun } from "@/lib/agent-jobs/active-runs"
import { retrySpecSessionAction } from "@/server/actions/dev-spec-sessions"

export function useRetrySpecSession() {
  const retryRun = useRetryRun()

  return useCallback(
    ({ id, title }: Pick<ActiveSessionRun["session"], "id" | "title">): Promise<void> =>
      retryRun({
        id,
        retry: () => retrySpecSessionAction(id),
        toastTitle: "Session relancée",
        target: title,
      }),
    [retryRun],
  )
}
