import { useCallback, useState, type ReactNode } from "react"
import { Ban, Rocket, RotateCcw } from "lucide-react"
import { toast } from "sonner"

import {
  StopRunDialog,
  type StopCloseReason,
} from "@/components/features/admin/agents/StopRunDialog"
import { stopRunAction } from "@/components/features/admin/agents/use-job-row-actions"
import { useIdempotentLaunch } from "@/components/features/admin/agents/use-launch-job"
import {
  AbandonRunDialog,
  type AbandonCloseReason,
} from "@/components/features/admin/dev/cards/AbandonRunDialog"
import type { FooterAction } from "@/components/features/admin/display/ActionFooter"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { joinParts, launchedToastDescription } from "@/lib/agent-jobs/jobs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import { cardRunActions, type CardRunAction } from "@/lib/dev/card-runs"
import { DEV_CARD_STATUS_LABELS, devCardRef } from "@/lib/dev/dev-cards"
import {
  abandonDevCardRun,
  launchDevCardRun,
  retryDevCardRun,
} from "@/server/actions/dev-card-runs"
import type { DevCardRow } from "@/server/queries/dev-cards"

const STOP_TEXTS = {
  description:
    "Le run s'interrompt tout de suite. Il se relance ou s'abandonne ensuite depuis la carte.",
  requestedToast: "Le run s'arrête à la fin de l'étape en cours.",
} as const

const ABANDON_DESCRIPTION =
  "Le worktree de la branche est retiré avec ses commits non poussés, ceux d'une autre carte de la feature compris. La carte n'a plus de run."

interface Confirmation {
  action: Extract<CardRunAction, "stop" | "abandon">
  card: DevCardRow
  // Ce que lisent les deux modales.
  name: string
  runId: string
}

interface DevCardRunControls {
  actionsOf: (card: DevCardRow) => readonly FooterAction[]
  // `reopen` rouvre la vue détail après une confirmation annulée.
  renderDialogs: (reopen: (card: DevCardRow) => void) => ReactNode
}

async function retry(card: DevCardRow): Promise<void> {
  const result = await retryDevCardRun(card.id)
  if (!result.ok) {
    toast.error(result.message)
    return
  }
  toast.success("Run relancé", {
    description: joinParts(devCardRef(card.number), RUN_STATUS_LABELS.queued),
  })
}

// Une carte inchangée rejoue la même demande, une carte modifiée en fait une autre.
const launchScopeOf = (card: DevCardRow): string => `${card.id}:${card.version}`

async function abandon({ card }: Confirmation) {
  const result = await abandonDevCardRun(card.id)
  if (result.ok) {
    const status = DEV_CARD_STATUS_LABELS[result.value.cardStatus]
    toast.success("Run abandonné", { description: joinParts(devCardRef(card.number), status) })
  }
  return result
}

/** Les actions de run de la vue détail d'une carte avec leurs confirmations. */
export function useDevCardRun(): DevCardRunControls {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [launchKeys] = useState(createIdempotencyKeys)
  const launchOnce = useIdempotentLaunch(launchKeys)

  const actionsOf = useCallback(
    (card: DevCardRow) => {
      const { run } = card
      const confirm = (action: Confirmation["action"]) => () => {
        if (run) setConfirmation({ action, card, name: card.title, runId: run.runId })
      }
      const launch = () =>
        launchOnce(
          launchScopeOf(card),
          (idempotencyKey) => launchDevCardRun(card.id, idempotencyKey),
          () => {
            toast.success("Run lancé", {
              description: launchedToastDescription(devCardRef(card.number)),
            })
          },
        )
      const footer: Record<CardRunAction, FooterAction> = {
        stop: stopRunAction(confirm("stop")),
        abandon: {
          key: "abandon",
          label: "Abandonner",
          icon: Ban,
          variant: "destructive",
          onClick: confirm("abandon"),
        },
        retry: {
          key: "retry",
          label: "Relancer",
          icon: RotateCcw,
          onClick: () => void retry(card),
        },
        launch: {
          key: "launch",
          label: card.launch.kind === "finalize" ? "Clôturer la feature" : "Lancer",
          icon: Rocket,
          onClick: () => void launch(),
        },
      }
      return cardRunActions(run, card.launch).map((action) => footer[action])
    },
    [launchOnce],
  )

  const renderDialogs = (reopen: (card: DevCardRow) => void) => {
    // Comme pour un job : annuler revient à la vue détail, confirmer non.
    const close = (reason: StopCloseReason | AbandonCloseReason) => {
      setConfirmation(null)
      if (reason === "dismissed" && confirmation) reopen(confirmation.card)
    }
    return (
      <>
        <StopRunDialog
          target={confirmation?.action === "stop" ? confirmation : null}
          {...STOP_TEXTS}
          onClose={close}
        />
        <AbandonRunDialog
          target={confirmation?.action === "abandon" ? confirmation : null}
          description={ABANDON_DESCRIPTION}
          abandon={async (target) => {
            const result = await abandon(target)
            // Une clôture ne change pas la version de la carte : sa clé rejouerait le run abandonné.
            if (result.ok) launchKeys.forget(launchScopeOf(target.card))
            return result
          }}
          onClose={close}
        />
      </>
    )
  }

  return { actionsOf, renderDialogs }
}
