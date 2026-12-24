"use client"

import { useState, useTransition, type ReactNode } from "react"
import { Trash2 } from "lucide-react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/features/admin/form/ConfirmDialog"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { deleteOutcomeOf, type DeleteOutcome, type DeleteResult } from "@/lib/admin/delete-outcome"
import { assertNever } from "@/lib/assert-never"
import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"

interface Props<M extends string> {
  trigger?: ReactNode
  // Nom de l'élément, pour « Supprimer « X » ? » : le titre nomme l'élément, jamais son type.
  name: string
  // Les trois libellés ne se donnent que pour un effacement qui ne supprime pas l'élément.
  title?: string
  confirmLabel?: string
  pendingLabel?: string
  description?: ReactNode
  // Refus connu au rendu (compteur de rattachements) ; le retour serveur reste la seule protection
  // si un rattachement survient entre l'affichage et la confirmation.
  denied?: string | null
  successMessage: string
  // Un résultat d'action brut est traduit par `denials` ; un DeleteOutcome déjà calculé passe tel quel.
  onDelete: () => Promise<DeleteResult<M> | DeleteOutcome>
  denials?: Partial<Record<M, string>>
}

export function ConfirmDeleteDialog<M extends string>({
  name,
  title = `Supprimer « ${name} » ?`,
  confirmLabel = "Supprimer",
  pendingLabel = "Suppression...",
  trigger = (
    <RowActionButton aria-label={`Supprimer ${name}`}>
      <Trash2 className="size-4" />
    </RowActionButton>
  ),
  description = "La suppression est définitive.",
  denied = null,
  successMessage,
  onDelete,
  denials,
}: Props<M>) {
  const [open, setOpen] = useState(false)
  const [serverDenied, setServerDenied] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const deniedMessage = denied ?? serverDenied

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (next) setServerDenied(null)
  }

  function handleConfirm() {
    startTransition(async () => {
      const result = await onDelete()
      const outcome = "status" in result ? result : deleteOutcomeOf(result, denials)
      switch (outcome.status) {
        case "deleted":
          toast.success(successMessage)
          setOpen(false)
          return
        case "denied":
          // Refus métier que le serveur vient d'opposer (élément encore rattaché).
          setServerDenied(outcome.reason)
          return
        case "failed":
          toast.error(GENERIC_ERROR_TOAST)
          setOpen(false)
          return
        default:
          assertNever(outcome)
      }
    })
  }

  return (
    <ConfirmDialog
      trigger={trigger}
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      description={
        // aria-live : le refus détecté par le serveur arrive après l'ouverture, dans ce même texte.
        <span aria-live="polite" className={deniedMessage ? "text-destructive" : undefined}>
          {deniedMessage ?? description}
        </span>
      }
      confirmLabel={pending ? pendingLabel : confirmLabel}
      confirmDisabled={pending || deniedMessage !== null}
      onConfirm={handleConfirm}
    />
  )
}
