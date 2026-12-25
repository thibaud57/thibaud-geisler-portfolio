import { useCallback, useState, type ReactNode } from "react"
import { Ban, FilePenLine, Rocket, RotateCcw } from "lucide-react"
import { toast } from "sonner"

import { useDevRunThread } from "@/components/features/admin/agents/AgentPanelProvider"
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
import { NewSpecSessionDialog } from "@/components/features/admin/dev/specs/NewSpecSessionDialog"
import type { FooterAction } from "@/components/features/admin/display/ActionFooter"
import { useRetryDevCardRun } from "@/components/features/admin/dev/cards/use-retry-dev-card-run"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { joinParts, launchedToastDescription } from "@/lib/agent-jobs/jobs"
import { cardRunActions, DEV_CARD_STOP_TEXTS, type CardRunAction } from "@/lib/dev/card-runs"
import { DEV_CARD_STATUS_LABELS, devCardRef } from "@/lib/dev/dev-cards"
import { abandonDevCardRun, launchDevCardRun } from "@/server/actions/dev-card-runs"
import type { DevCardRow } from "@/server/queries/dev-cards"
import type { DevProjectOption } from "@/server/queries/dev-projects"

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

/** Les actions de run de la vue détail d'une carte avec leurs confirmations et le formulaire de sa spec. */
export function useDevCardRun(projectOptions: readonly DevProjectOption[]): DevCardRunControls {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [specCard, setSpecCard] = useState<DevCardRow | null>(null)
  const [launchKeys] = useState(createIdempotencyKeys)
  const launchOnce = useIdempotentLaunch(launchKeys)
  const retry = useRetryDevCardRun()
  const { close: closeThread } = useDevRunThread()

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
        // Une carte sans référence ni issue ne lance pas de run : sa spec d'abord, par le formulaire d'une session.
        write_spec: {
          key: "spec",
          label: "Rédiger la spec",
          icon: FilePenLine,
          variant: "outline",
          onClick: () => {
            setSpecCard(card)
          },
        },
      }
      return cardRunActions(run, card.launch).map((action) => footer[action])
    },
    [launchOnce, retry],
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
          {...DEV_CARD_STOP_TEXTS}
          onClose={close}
        />
        <AbandonRunDialog
          target={confirmation?.action === "abandon" ? confirmation : null}
          description={ABANDON_DESCRIPTION}
          abandon={async (target) => {
            const result = await abandon(target)
            if (result.ok) {
              // Une clôture ne change pas la version de la carte : sa clé rejouerait le run abandonné.
              launchKeys.forget(launchScopeOf(target.card))
              // Le fil resté ouvert proposerait encore de relancer un run que la carte n'a plus.
              closeThread(target.runId)
            }
            return result
          }}
          onClose={close}
        />
        <NewSpecSessionDialog
          projectOptions={projectOptions.filter(({ hasRepo }) => hasRepo)}
          preset={
            specCard && {
              kind: "quick_spec",
              projectId: specCard.project.id,
              title: specCard.title,
              notes: specCard.notes,
              cardId: specCard.id,
            }
          }
          open={specCard !== null}
          // Lancée ou annulée, on reste sur la carte.
          onOpenChange={(open) => {
            if (open || specCard === null) return
            setSpecCard(null)
            reopen(specCard)
          }}
        />
      </>
    )
  }

  return { actionsOf, renderDialogs }
}
