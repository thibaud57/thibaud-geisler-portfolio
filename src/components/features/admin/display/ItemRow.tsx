"use client"

import {
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react"
import { Check, Pencil, Plus, Trash2, X } from "lucide-react"
import { toast } from "sonner"

import { RemovalConfirmation } from "@/components/features/admin/display/RemovalConfirmation"
import { TextareaField } from "@/components/features/admin/form/TextareaField"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"
import { formatDateOnly } from "@/lib/date-time"
import type { DeleteState } from "@/lib/form-state"
import { cn } from "@/lib/utils"

interface ItemFieldsProps {
  // Le texte de l'élément, qui prend la place.
  main: ReactNode
  // Champ court : groupe, date, statut, référence.
  side?: ReactNode
  // Boutons, sur la dernière rangée du formulaire.
  actions?: ReactNode
}

// Une rangée de champs, à l'ajout comme en modification. Au téléphone, le texte passe au-dessus.
export function ItemFields({ main, side, actions }: ItemFieldsProps) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_var(--item-actions)] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_var(--item-actions)]">
      <div className={side ? "max-sm:col-span-2" : "sm:col-span-2"}>{main}</div>
      {side ? <div className={cn(!actions && "col-span-2")}>{side}</div> : null}
      {actions ? <div className="flex gap-2">{actions}</div> : null}
    </div>
  )
}

interface ItemTextFieldProps extends Omit<
  ComponentProps<typeof TextareaField>,
  "className" | "onKeyDown"
> {
  // Un texte à plusieurs paragraphes : Entrée y va à la ligne au lieu de valider la rangée.
  multiline?: boolean
}

// Le texte d'un élément : à la hauteur d'un champ, il grandit avec la saisie.
export function ItemTextField({ multiline = false, ...props }: ItemTextFieldProps) {
  return (
    <TextareaField
      {...props}
      rows={1}
      className="min-h-8 resize-none py-0.75 md:py-1.25"
      onKeyDown={(event) => {
        if (multiline || event.key !== "Enter" || event.nativeEvent.isComposing) return
        event.preventDefault()
        // Par le bouton : désactivé pendant l'envoi, il ignore une seconde Entrée, ce que `requestSubmit` ne fait pas.
        event.currentTarget.form?.querySelector<HTMLButtonElement>("[type=submit]")?.click()
      }}
    />
  )
}

interface ItemLineProps {
  // État ou glyphe de l'élément.
  leading: ReactNode
  children: ReactNode
  // Référence ou fichier, avant la fin de ligne.
  extra?: ReactNode
  // Date ou état, au bord droit : les actions le remplacent au survol et le suivent au toucher.
  end?: ReactNode
  // Absentes d'une ligne qui n'a rien à modifier : sa fin est alors son `extra`.
  actions?: ReactNode
}

// La ligne d'un élément (tâche, livrable, point ouvert, note, chantier lié, relevé), dans une liste `ul`.
export function ItemLine({ leading, children, extra, end, actions }: ItemLineProps) {
  return (
    <li className="group/row -mx-2 flex flex-wrap items-start gap-x-2 gap-y-1 rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
      <span className="flex size-5 shrink-0 items-center justify-center">{leading}</span>
      <div className="min-w-40 flex-1">{children}</div>
      <div className="ml-auto flex max-w-full min-w-0 shrink-0 items-start gap-2">
        {extra}
        {actions === undefined ? null : (
          <span className="relative flex h-5 min-w-18 shrink-0 items-center justify-end gap-2">
            <span className="transition-opacity group-hover/row:opacity-0 group-has-focus-visible/row:opacity-0 group-has-aria-expanded/row:opacity-0 pointer-coarse:opacity-100">
              {end}
            </span>
            <span className="absolute inset-y-0 right-0 flex items-center opacity-0 transition-opacity group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100 group-has-aria-expanded/row:opacity-100 pointer-coarse:static pointer-coarse:opacity-100">
              {actions}
            </span>
          </span>
        )}
      </div>
    </li>
  )
}

export function ItemDate({ date }: { date: Date }) {
  return <span className="text-xs text-muted-foreground tabular-nums">{formatDateOnly(date)}</span>
}

interface CheckLineProps extends Pick<ItemLineProps, "extra" | "actions"> {
  label: string
  // Sous le libellé, hors du barré : la résolution d'un point.
  detail?: string | null
  // Jour où l'élément a été coché, `null` tant qu'il ne l'est pas.
  checkedOn: Date | null
  // Jour montré tant que l'élément n'est pas coché.
  pendingOn?: Date
  onToggle: (next: boolean) => Promise<void>
}

// Un élément qui se coche : une tâche faite, un point résolu.
export function CheckLine({
  label,
  detail,
  checkedOn,
  pendingOn,
  onToggle,
  extra,
  actions,
}: CheckLineProps) {
  const checkboxId = useId()
  // Coche immédiate, annulée d'elle-même si l'action échoue.
  const [checked, setChecked] = useOptimistic(checkedOn !== null)
  const [, startToggle] = useTransition()
  const date = checked ? checkedOn : pendingOn

  return (
    <ItemLine
      leading={
        <Checkbox
          id={checkboxId}
          checked={checked}
          onCheckedChange={(value) => {
            startToggle(async () => {
              setChecked(value === true)
              await onToggle(value === true)
            })
          }}
        />
      }
      extra={extra}
      end={date ? <ItemDate date={date} /> : null}
      actions={actions}
    >
      <label
        htmlFor={checkboxId}
        className={cn("block cursor-pointer", checked && "text-muted-foreground line-through")}
      >
        {label}
      </label>
      {detail ? <p>{detail}</p> : null}
    </ItemLine>
  )
}

// L'état d'un élément en tête de sa ligne : le glyphe le montre, le clic le fait avancer.
export function RowStateButton({
  label,
  className,
  ...props
}: Omit<ComponentProps<typeof RowActionButton>, "aria-label" | "asChild"> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <RowActionButton aria-label={label} className={cn("-my-1", className)} {...props} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

// Le toast dit le résultat, la page se relit d'elle-même.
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
  // La question de la confirmation : « Supprimer cette tâche ? ».
  confirmMessage: string
  deleting: boolean
  onEdit: () => void
  onDelete: () => void
}

export function RowActions({
  subject,
  confirmMessage,
  deleting,
  onEdit,
  onDelete,
}: RowActionsProps) {
  const [confirming, setConfirming] = useState(false)

  return (
    <>
      <RowActionButton aria-label={`Modifier ${subject}`} onClick={onEdit}>
        <Pencil className="size-4" />
      </RowActionButton>
      <Popover open={confirming} onOpenChange={setConfirming}>
        <PopoverTrigger asChild>
          <RowActionButton aria-label={`Supprimer ${subject}`} disabled={deleting}>
            <Trash2 className="size-4" />
          </RowActionButton>
        </PopoverTrigger>
        <PopoverContent align="end">
          <RemovalConfirmation
            message={confirmMessage}
            confirmLabel="Supprimer"
            deleting={deleting}
            onCancel={() => {
              setConfirming(false)
            }}
            onConfirm={onDelete}
          />
        </PopoverContent>
      </Popover>
    </>
  )
}

interface EditableRowProps {
  form: (onDone: () => void) => ReactNode
  children: (onEdit: () => void) => ReactNode
}

// La ligne ou son formulaire d'édition, sans cadre. Les hooks de la ligne vivent dans le composant que
// `children` rend : il se démonte pendant l'édition.
export function EditableRow({ form, children }: EditableRowProps) {
  const [editing, setEditing] = useState(false)

  return editing ? (
    <li>
      {form(() => {
        setEditing(false)
      })}
    </li>
  ) : (
    children(() => {
      setEditing(true)
    })
  )
}

interface InlineFormProps {
  onSubmit: ComponentProps<"form">["onSubmit"]
  pending: boolean
  onCancel: () => void
  // Reçoit les boutons, à poser sur la dernière rangée.
  children: (actions: ReactNode) => ReactNode
}

// Modification en place : les rangées de l'ajout, le « + » devenu ✕ et ✓.
export function InlineForm({ onSubmit, pending, onCancel, children }: InlineFormProps) {
  const formRef = useRef<HTMLFormElement>(null)

  // Le déclencheur de l'édition disparaît avec la ligne : sans cela, le focus reste sur la modale.
  useEffect(() => {
    const field = formRef.current?.querySelector("textarea")
    field?.focus()
    field?.setSelectionRange(field.value.length, field.value.length)
  }, [])

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-2 py-1.5 [--item-actions:4.5rem]"
    >
      {children(
        <>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Annuler"
            onClick={onCancel}
          >
            <X aria-hidden />
          </Button>
          <Button type="submit" size="icon" aria-label="Enregistrer" disabled={pending}>
            <Check aria-hidden />
          </Button>
        </>,
      )}
    </form>
  )
}

interface ItemAddFormProps {
  onSubmit: ComponentProps<"form">["onSubmit"]
  pending: boolean
  submitLabel: string
  // Reçoit le bouton, à poser au bout de la rangée.
  children: (action: ReactNode) => ReactNode
}

// Ajout au pied d'une liste : une seule rangée, validée par « + » ou par Entrée.
export function ItemAddForm({ onSubmit, pending, submitLabel, children }: ItemAddFormProps) {
  return (
    <form onSubmit={onSubmit} noValidate className="[--item-actions:2rem]">
      {children(
        <Button
          type="submit"
          variant="outline"
          size="icon"
          aria-label={submitLabel}
          disabled={pending}
        >
          <Plus aria-hidden />
        </Button>,
      )}
    </form>
  )
}
