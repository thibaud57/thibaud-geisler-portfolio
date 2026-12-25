"use client"

import { useCallback, useState } from "react"

import { useEditableRowDetail } from "@/components/features/admin/detail/use-editable-row-detail"
import { buildPlacementDetail } from "@/components/features/admin/finances/investissement/placement-detail"
import { PlacementFormDialog } from "@/components/features/admin/finances/investissement/PlacementFormDialog"
import { StatementFormDialog } from "@/components/features/admin/finances/investissement/StatementFormDialog"
import { allocation } from "@/lib/finances/placement-views"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminPlacement } from "@/server/queries/finances"

type Statement = AdminPlacement["statements"][number]

interface StatementForm {
  readonly placement: AdminPlacement
  readonly statement: Statement | null
  // Ouverte depuis la vue détail, elle la rouvre à l'enregistrement.
  readonly fromDetail: boolean
}

interface Options {
  placements: readonly AdminPlacement[]
  companies: readonly CompanyOption[]
  today: Date
}

/** La vue détail d'un placement et les modales ouvertes sur lui, communes aux vues d'Investissement. */
export function usePlacementDetail({ placements, companies, today }: Options) {
  const year = today.getUTCFullYear()
  const [statementForm, setStatementForm] = useState<StatementForm | null>(null)
  const build = useCallback(
    (
      placement: AdminPlacement,
      { onEdit, closeThen }: { onEdit: () => void; closeThen: (next: () => void) => void },
    ) => {
      const openStatement = (statement: Statement | null) => {
        closeThen(() => {
          setStatementForm({ placement, statement, fromDetail: true })
        })
      }
      const share = allocation(placements).find((row) => row.id === placement.id)?.share ?? null
      return buildPlacementDetail(placement, year, share, {
        onEdit,
        onAddStatement: () => {
          openStatement(null)
        },
        onEditStatement: openStatement,
      })
    },
    [placements, year],
  )
  const { open, openAfterClose, dialog, form, openForm, closeForm, reopenAfterSave } =
    useEditableRowDetail({ rows: placements, build })

  // Depuis une ligne de table : rien à rouvrir ensuite.
  const editStatement = useCallback((placement: AdminPlacement, statement: Statement) => {
    setStatementForm({ placement, statement, fromDetail: false })
  }, [])

  // La ligne relue : absente, le placement a disparu et sa fiche ne se rouvre pas.
  const current = (placement: AdminPlacement) =>
    placements.find((candidate) => candidate.id === placement.id)

  const dialogs = (
    <>
      {dialog}
      {form?.target ? (
        <PlacementFormDialog
          key={form.target.id}
          placement={form.target}
          companies={companies}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) closeForm()
          }}
          onSaved={() => {
            if (form.target) reopenAfterSave(current(form.target))
          }}
        />
      ) : null}
      {statementForm ? (
        <StatementFormDialog
          placements={placements}
          placement={statementForm.placement}
          statement={statementForm.statement}
          today={today}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setStatementForm(null)
          }}
          onSaved={() => {
            const saved = current(statementForm.placement)
            if (statementForm.fromDetail && saved) openAfterClose(saved)
          }}
        />
      ) : null}
    </>
  )

  return { open, openForm, editStatement, dialogs }
}
