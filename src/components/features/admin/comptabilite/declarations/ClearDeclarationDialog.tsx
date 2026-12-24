"use client"

import { Trash2 } from "lucide-react"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import type { DeleteResult } from "@/lib/admin/delete-outcome"
import { assertNever } from "@/lib/assert-never"
import type { DeclarationClearKind } from "@/lib/comptabilite/declaration-views"

const PURCHASES_RELEASED = " Les achats liés repassent « à récupérer »."

// Une période déduite reste dans la liste : seul change ce qu'elle perd et ce qu'elle libère.
function keptPeriodConfirmation(periodLabel: string, erased: string, released = "") {
  return {
    title: `Effacer la déclaration « ${periodLabel} » ?`,
    description: `${erased} sont effacés.${released} La période reste : elle vient des factures encaissées et repasse simplement « à déclarer ».`,
    confirmLabel: "Effacer",
    pendingLabel: "Effacement...",
  }
}

function confirmationOf(kind: DeclarationClearKind, periodLabel: string) {
  switch (kind) {
    case "derived":
      return keptPeriodConfirmation(periodLabel, "Dates, notes et justificatif")
    case "derived_vat":
      return keptPeriodConfirmation(
        periodLabel,
        "Autre TVA déductible, dates, notes et justificatif",
        PURCHASES_RELEASED,
      )
    case "deposit":
      return { description: "L'acompte n'est plus imputé à la CA12 de son exercice." }
    case "stored":
      return {
        description: `Cette période ne vient pas de votre régime actuel : elle disparaît de la liste.${PURCHASES_RELEASED}`,
      }
    case "empty_month":
      return {
        description:
          "Aucune facture n'a été encaissée ce mois-là : la période disparaît de la liste.",
      }
    default:
      return assertNever(kind)
  }
}

interface Props {
  periodLabel: string
  kind: DeclarationClearKind
  onDelete: () => Promise<DeleteResult<"unknown_error">>
}

export function ClearDeclarationDialog({ periodLabel, kind, onDelete }: Props) {
  return (
    <ConfirmDeleteDialog
      {...confirmationOf(kind, periodLabel)}
      name={periodLabel}
      trigger={
        <RowActionButton aria-label={`Effacer la déclaration ${periodLabel}`}>
          <Trash2 className="size-4" />
        </RowActionButton>
      }
      successMessage="Déclaration effacée"
      onDelete={onDelete}
    />
  )
}
