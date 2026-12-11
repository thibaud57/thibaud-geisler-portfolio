"use client"

import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react"
import { Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { Button } from "@/components/ui/button"
import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"
import type { DeleteState } from "@/lib/form-state"
import { cn } from "@/lib/utils"

// La ligne d'un élément de chantier (tâche, livrable, point, note) : chaque bloc ajoute son alignement.
export const ITEM_ROW_CLASS = "group/row -mx-2 flex rounded-sm px-2 py-1.5 text-sm hover:bg-accent"

// Sans le survol (écran tactile), les actions de la ligne restent visibles.
export const ROW_ACTIONS_CLASS =
  "flex shrink-0 opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:opacity-100"

// Suppression en un clic : le toast dit le résultat, la page se relit d'elle-même.
export function useDeleteItem(destroy: () => Promise<DeleteState>, deletedToast: string) {
  const [deleting, startDelete] = useTransition()

  function remove() {
    startDelete(async () => {
      const result = await destroy().catch(() => null)
      if (result?.ok) toast.success(deletedToast)
      else toast.error(GENERIC_ERROR_TOAST)
    })
  }

  return { deleting, remove }
}

interface RowActionsProps {
  // Complète « Modifier » et « Supprimer » dans le nom des boutons.
  subject: string
  deleting: boolean
  onEdit: () => void
  onDelete: () => void
}

export function RowActions({ subject, deleting, onEdit, onDelete }: RowActionsProps) {
  return (
    <span className={ROW_ACTIONS_CLASS}>
      <RowActionButton aria-label={`Modifier ${subject}`} onClick={onEdit}>
        <Pencil className="size-4" />
      </RowActionButton>
      <RowActionButton aria-label={`Supprimer ${subject}`} disabled={deleting} onClick={onDelete}>
        <Trash2 className="size-4" />
      </RowActionButton>
    </span>
  )
}

interface EditableRowProps {
  // Classes de la ligne en lecture ; le formulaire d'édition remplace la ligne sans cadre.
  className: string
  form: (onDone: () => void) => ReactNode
  children: (onEdit: () => void) => ReactNode
}

// Les hooks de la vue vivent dans le composant que `children` rend : il se démonte pendant l'édition.
export function EditableRow({ className, form, children }: EditableRowProps) {
  const [editing, setEditing] = useState(false)

  return editing ? (
    <li>
      {form(() => {
        setEditing(false)
      })}
    </li>
  ) : (
    <li className={className}>
      {children(() => {
        setEditing(true)
      })}
    </li>
  )
}

interface InlineFormProps {
  onSubmit: ComponentProps<"form">["onSubmit"]
  pending: boolean
  onCancel: () => void
  submitLabel?: string
  className?: string
  children: ReactNode
}

export function InlineForm({
  onSubmit,
  pending,
  onCancel,
  submitLabel = "Enregistrer",
  className,
  children,
}: InlineFormProps) {
  const formRef = useRef<HTMLFormElement>(null)

  // Le déclencheur de l'édition disparaît avec la ligne : sans cela, le focus reste sur la modale.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("input:not([type=hidden]), textarea")?.focus()
  }, [])

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      className={cn("flex flex-col gap-2", className)}
    >
      {children}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
