import { useCallback, useState, type ReactNode } from "react"

import { buildDevCardDetail } from "@/components/features/admin/dev/cards/dev-card-detail"
import { DevCardFormDialog } from "@/components/features/admin/dev/cards/DevCardFormDialog"
import { useDevCardRun } from "@/components/features/admin/dev/cards/use-dev-card-run"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import type { SingleSelectOption } from "@/components/features/admin/form/SingleSelectCombobox"
import type { DevCardRow } from "@/server/queries/dev-cards"

interface Options {
  cards: readonly DevCardRow[]
  projectOptions: readonly SingleSelectOption[]
  inUrl?: boolean
}

interface FormTarget {
  card: DevCardRow
  // Le formulaire venu de la fiche la rouvre après l'enregistrement.
  fromDetail: boolean
}

interface DevCardDetail {
  openDetail: (card: DevCardRow) => void
  openEdit: (card: DevCardRow) => void
  dialogs: ReactNode
}

export function useDevCardDetail({ cards, projectOptions, inUrl }: Options): DevCardDetail {
  // Survit à la désélection : « Modifier » ferme la vue détail avant d'ouvrir le formulaire.
  const [formTarget, setFormTarget] = useState<FormTarget | null>(null)

  const { actionsOf, renderDialogs } = useDevCardRun()

  const build = useCallback(
    (card: DevCardRow) =>
      buildDevCardDetail(card, {
        onEdit: () => {
          setFormTarget({ card, fromDetail: true })
        },
        actions: actionsOf(card),
      }),
    [actionsOf],
  )
  const openEdit = useCallback((card: DevCardRow) => {
    setFormTarget({ card, fromDetail: false })
  }, [])

  const { open, openAfterClose, dialog } = useRowDetail({ rows: cards, build, inUrl })

  const dialogs = (
    <>
      {dialog}
      {renderDialogs(openAfterClose)}
      {formTarget ? (
        <DevCardFormDialog
          key={formTarget.card.id}
          card={formTarget.card}
          projectOptions={projectOptions}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setFormTarget(null)
          }}
          onSaved={() => {
            if (formTarget.fromDetail) openAfterClose(formTarget.card)
          }}
        />
      ) : null}
    </>
  )

  return { openDetail: open, openEdit, dialogs }
}
