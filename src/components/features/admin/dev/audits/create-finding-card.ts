import { toast } from "sonner"

import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { DEV_CARD_STATUS_LABELS, devCardRef } from "@/lib/dev/dev-cards"
import type { DevFindingId } from "@/lib/ids"
import { createFindingCardAction } from "@/server/actions/dev-audits"
import type { FindingRow } from "@/server/queries/dev-audits"

// Hors des composants : la vue détail se ferme avant la réponse, un second clic resterait possible.
const creating = new Set<DevFindingId>()

/** « Créer une carte » depuis un constat, en liste comme dans sa fiche. */
export async function createCardFromFinding({
  id,
  project,
}: Pick<FindingRow, "id" | "project">): Promise<void> {
  if (creating.has(id)) return
  creating.add(id)
  const result = await createFindingCardAction(id)
    .catch(() => null)
    .finally(() => {
      creating.delete(id)
    })
  if (!result?.ok) {
    toast.error(result?.message ?? GENERIC_ERROR_TOAST)
    return
  }
  toast.success("Carte créée", {
    description: joinParts(
      devCardRef(result.value.number),
      project.name,
      DEV_CARD_STATUS_LABELS.BACKLOG,
    ),
  })
}
