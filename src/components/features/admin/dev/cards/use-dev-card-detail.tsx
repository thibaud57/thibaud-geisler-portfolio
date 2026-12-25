import { useCallback, type ReactNode } from "react"

import { useDevRunThread } from "@/components/features/admin/agents/AgentPanelProvider"
import { buildDevCardDetail } from "@/components/features/admin/dev/cards/dev-card-detail"
import {
  devCardRunRefOf,
  devCardThreadOf,
} from "@/components/features/admin/dev/cards/dev-card-thread"
import { DevCardFormDialog } from "@/components/features/admin/dev/cards/DevCardFormDialog"
import { useDevCardRun } from "@/components/features/admin/dev/cards/use-dev-card-run"
import {
  specSessionRunRefOf,
  specSessionThreadOf,
} from "@/components/features/admin/dev/specs/spec-session-thread"
import { useEditableRowDetail } from "@/components/features/admin/detail/use-editable-row-detail"
import type { DevCardRow } from "@/server/queries/dev-cards"
import type { DevProjectOption } from "@/server/queries/dev-projects"

interface Options {
  cards: readonly DevCardRow[]
  projectOptions: readonly DevProjectOption[]
  inUrl?: boolean
}

interface DevCardDetail {
  openDetail: (card: DevCardRow) => void
  openEdit: (card: DevCardRow) => void
  dialogs: ReactNode
}

export function useDevCardDetail({ cards, projectOptions, inUrl }: Options): DevCardDetail {
  const { actionsOf, renderDialogs } = useDevCardRun(projectOptions)
  const { open: openThread } = useDevRunThread()

  const build = useCallback(
    (
      card: DevCardRow,
      { onEdit, closeThen }: { onEdit: () => void; closeThen: (next: () => void) => void },
    ) =>
      buildDevCardDetail(card, {
        onEdit,
        onOpenThread: () => {
          const { run } = card
          if (!run) return
          // Le fil flotte sous les modales : la fiche se ferme d'abord, comme pour un job.
          closeThen(() => {
            openThread(devCardThreadOf(devCardRunRefOf(card, run)))
          })
        },
        onOpenSessionThread: () => {
          const { session, project } = card
          if (!session) return
          closeThen(() => {
            const ref = specSessionRunRefOf({ ...session, project })
            openThread(specSessionThreadOf(ref))
          })
        },
        actions: actionsOf(card),
      }),
    [actionsOf, openThread],
  )
  const { open, openAfterClose, dialog, form, openForm, closeForm, reopenAfterSave } =
    useEditableRowDetail({ rows: cards, build, inUrl })
  const card = form?.target

  const dialogs = (
    <>
      {dialog}
      {renderDialogs(openAfterClose)}
      {card ? (
        <DevCardFormDialog
          key={card.id}
          card={card}
          projectOptions={projectOptions}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) closeForm()
          }}
          onSaved={() => {
            reopenAfterSave(card)
          }}
        />
      ) : null}
    </>
  )

  return { openDetail: open, openEdit: openForm, dialogs }
}
