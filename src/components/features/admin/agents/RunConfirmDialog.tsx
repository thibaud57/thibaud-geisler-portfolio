"use client"

import { useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/features/admin/form/ConfirmDialog"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

interface Props<Target, Value> {
  /** `null` : la modale est fermée. */
  target: Target | null
  title: (target: Target) => ReactNode
  description: string
  actionLabel: string
  act: (target: Target) => Promise<JobActionResult<Value>>
  /** Après un succès seulement : à l'appelant de fermer la modale. */
  onDone: (value: Value, target: Target) => void
  onDismiss: () => void
}

type AlertProps<Target, Value> = Omit<Props<Target, Value>, "target"> & {
  shown: Target
  open: boolean
}

function RunConfirmAlert<Target, Value>({
  shown,
  open,
  title,
  description,
  actionLabel,
  act,
  onDone,
  onDismiss,
}: AlertProps<Target, Value>) {
  const [pending, startTransition] = useTransition()

  const handleConfirm = () => {
    startTransition(async () => {
      const result = await act(shown)
      if (!result.ok) {
        toast.error(result.message)
        return
      }

      onDone(result.value, shown)
    })
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onDismiss()
      }}
      title={title(shown)}
      description={description}
      confirmLabel={actionLabel}
      confirmDisabled={pending}
      onConfirm={handleConfirm}
    />
  )
}

/** Confirmation d'une action sur un run, à issue destructive. */
export function RunConfirmDialog<Target, Value>({ target, ...props }: Props<Target, Value>) {
  // La cible reste affichée pendant l'animation de fermeture : le parent la remet à `null` dès le clic.
  const [shown, setShown] = useState<Target | null>(null)
  if (target !== null && target !== shown) setShown(() => target)

  return shown === null ? null : <RunConfirmAlert {...props} shown={shown} open={target !== null} />
}
