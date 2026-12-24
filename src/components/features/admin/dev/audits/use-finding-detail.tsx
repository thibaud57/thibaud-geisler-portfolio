import { useCallback, type ReactNode } from "react"

import { useEditableRowDetail } from "@/components/features/admin/detail/use-editable-row-detail"
import { createCardFromFinding } from "@/components/features/admin/dev/audits/create-finding-card"
import { buildFindingDetail } from "@/components/features/admin/dev/audits/finding-detail"
import { FindingFormDialog } from "@/components/features/admin/dev/audits/FindingFormDialog"
import type { FindingRow } from "@/server/queries/dev-audits"

interface FindingDetail {
  openDetail: (finding: FindingRow) => void
  openEdit: (finding: FindingRow) => void
  dialogs: ReactNode
}

/** La fiche d'un constat et sa modale de modification. */
export function useFindingDetail(findings: readonly FindingRow[]): FindingDetail {
  const build = useCallback(
    (finding: FindingRow, { onEdit }: { onEdit: () => void }) =>
      buildFindingDetail(finding, {
        onEdit,
        onCreateCard: () => void createCardFromFinding(finding),
      }),
    [],
  )
  const { open, dialog, form, openForm, closeForm, reopenAfterSave } = useEditableRowDetail({
    rows: findings,
    build,
  })
  const finding = form?.target

  const dialogs = (
    <>
      {dialog}
      {finding ? (
        <FindingFormDialog
          key={finding.id}
          finding={finding}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) closeForm()
          }}
          onSaved={() => {
            reopenAfterSave(finding)
          }}
        />
      ) : null}
    </>
  )

  return { openDetail: open, openEdit: openForm, dialogs }
}
