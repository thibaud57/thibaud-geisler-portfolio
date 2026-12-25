import { useCallback } from "react"

import { useRetryRun } from "@/components/features/admin/agents/use-retry-run"
import { devCardRef } from "@/lib/dev/dev-cards"
import { retryDevCardRun } from "@/server/actions/dev-card-runs"
import type { DevCardRow } from "@/server/queries/dev-cards"

/** « Relancer » le run d'une carte, depuis sa fiche comme depuis le panneau des runs. */
export function useRetryDevCardRun() {
  const retryRun = useRetryRun()

  return useCallback(
    ({ id, number }: Pick<DevCardRow, "id" | "number">): Promise<void> =>
      retryRun({
        id,
        retry: () => retryDevCardRun(id),
        toastTitle: "Run relancé",
        target: devCardRef(number),
      }),
    [retryRun],
  )
}
