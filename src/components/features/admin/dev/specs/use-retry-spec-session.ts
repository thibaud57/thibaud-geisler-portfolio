import { useCallback } from "react"

import { useRetryRun } from "@/components/features/admin/agents/use-retry-run"
import type { SpecSessionRunRef } from "@/components/features/admin/dev/specs/spec-session-thread"
import { retrySpecSessionAction } from "@/server/actions/dev-spec-sessions"

/** « Relancer » une session de specs, depuis le panneau des runs. */
export function useRetrySpecSession() {
  const retryRun = useRetryRun()

  return useCallback(
    ({ id, title }: SpecSessionRunRef["session"]): Promise<void> =>
      retryRun({
        id,
        retry: () => retrySpecSessionAction(id),
        toastTitle: "Session relancée",
        target: title,
      }),
    [retryRun],
  )
}
