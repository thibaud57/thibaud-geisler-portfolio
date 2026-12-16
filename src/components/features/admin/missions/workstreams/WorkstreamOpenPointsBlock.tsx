"use client"

import { useActionState, useId, useState, useTransition } from "react"
import { ChevronRight } from "lucide-react"
import { toast } from "sonner"

import {
  EditableRow,
  InlineForm,
  ITEM_ROW_CLASS,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/missions/workstreams/ItemRow"
import { DateField } from "@/components/features/admin/form/DateField"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { TextareaField } from "@/components/features/admin/form/TextareaField"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { GENERIC_ERROR_TOAST, STALE_RECORD_TOAST, WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import { dateOnlyToLocal, formatDateOnly, localToday } from "@/lib/date-time"
import type { WorkstreamId } from "@/lib/ids"
import { OPEN_POINT_ICON, RESOLVED_POINT_ICON } from "@/lib/missions/workstreams"
import { cn } from "@/lib/utils"
import {
  addOpenPointAction,
  deleteOpenPointAction,
  reopenOpenPointAction,
  resolveOpenPointAction,
  updateOpenPointAction,
} from "@/server/actions/workstream-items"
import {
  initialOpenPointFormState,
  initialOpenPointResolutionFormState,
  type OpenPointChangeState,
  type OpenPointResolutionFormState,
} from "@/server/actions/workstream-items.types"
import type { WorkstreamDetail, WorkstreamOpenPointItem } from "@/server/queries/workstreams"

const OPEN_POINT_GONE_TOAST = "Ce point a été supprimé"

const OPEN_POINT_CHANGE_ERROR_TOASTS = {
  open_point_not_found: OPEN_POINT_GONE_TOAST,
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<Extract<OpenPointChangeState, { ok: false }>["message"], string>

const RESOLVE_ERROR_TOASTS = {
  workstream_not_found: WORKSTREAM_GONE_TOAST,
  open_point_not_found: OPEN_POINT_GONE_TOAST,
  record_stale: STALE_RECORD_TOAST,
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<
  NonNullable<Extract<OpenPointResolutionFormState, { ok: false }>["message"]>,
  string
>

interface Props {
  workstreamId: WorkstreamId
  openPoints: WorkstreamDetail["openPoints"]
  resolvedPoints: WorkstreamDetail["resolvedPoints"]
}

export function WorkstreamOpenPointsBlock({ workstreamId, openPoints, resolvedPoints }: Props) {
  return (
    <div className="flex flex-col gap-3">
      {openPoints.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {openPoints.map((point) => (
            <OpenPointRow key={point.id} point={point} />
          ))}
        </ul>
      ) : null}
      {resolvedPoints.length > 0 ? <ResolvedHistory points={resolvedPoints} /> : null}
      <AddOpenPointForm workstreamId={workstreamId} />
    </div>
  )
}

function OpenPointRow({ point }: { point: WorkstreamOpenPointItem }) {
  return (
    <EditableRow
      className={cn(ITEM_ROW_CLASS, "flex-wrap items-start gap-x-2 gap-y-1")}
      form={(onDone) => <EditOpenPointForm point={point} onDone={onDone} />}
    >
      {(onEdit) => <OpenPointItem point={point} onEdit={onEdit} />}
    </EditableRow>
  )
}

function OpenPointItem({ point, onEdit }: { point: WorkstreamOpenPointItem; onEdit: () => void }) {
  const { deleting, remove } = useDeleteItem(
    () => deleteOpenPointAction(point.id),
    "Point ouvert supprimé",
  )

  return (
    <>
      <OPEN_POINT_ICON className="mt-0.5 size-4 shrink-0 text-warning" />
      <span className="min-w-40 flex-1">{point.text}</span>
      <div className="ml-auto flex shrink-0 items-start gap-2">
        <ResolveButton point={point} />
        <span className="py-0.5 text-xs text-muted-foreground">
          depuis <span className="tabular-nums">{formatDateOnly(point.openedOn)}</span>
        </span>
        <RowActions subject={point.text} deleting={deleting} onEdit={onEdit} onDelete={remove} />
      </div>
    </>
  )
}

function ResolveButton({ point }: { point: WorkstreamOpenPointItem }) {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="-my-0.5">
          Résoudre
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end">
        <ResolveForm
          point={point}
          onDone={() => {
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

function ResolveForm({ point, onDone }: { point: WorkstreamOpenPointItem; onDone: () => void }) {
  const fieldId = useId()
  // Le toast part d'ici, pas d'un effet du formulaire : la relecture qui suit ôte le point des points ouverts et démonte la ligne avant l'effet.
  const [state, formAction, pending] = useActionState(
    async (previous: OpenPointResolutionFormState, formData: FormData) => {
      const next: OpenPointResolutionFormState = await resolveOpenPointAction(
        point.id,
        previous,
        formData,
      ).catch(() => ({ ok: false, errors: {}, message: "unknown_error" }))
      if (next.ok === true) {
        toast.success("Point résolu")
        onDone()
      } else if (next.message !== null) {
        toast.error(RESOLVE_ERROR_TOASTS[next.message])
      }
      return next
    },
    initialOpenPointResolutionFormState,
  )
  const handleSubmit = useFormActionSubmit(formAction)

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone} submitLabel="Résoudre">
      <TextareaField
        id={fieldId}
        name="resolution"
        label="Résolution (facultatif)"
        errors={state.errors.resolution}
      />
    </InlineForm>
  )
}

function ResolvedHistory({ points }: { points: WorkstreamDetail["resolvedPoints"] }) {
  const count = points.length

  return (
    <Collapsible className="flex flex-col gap-1">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="group/history -ml-2.5 self-start text-muted-foreground"
        >
          <ChevronRight
            data-icon="inline-start"
            className="transition-transform group-data-[state=open]/history:rotate-90"
          />
          {count} {count > 1 ? "résolus" : "résolu"}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="flex flex-col gap-1">
          {points.map((point) => (
            <ResolvedPointRow key={point.id} point={point} />
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

function ResolvedPointRow({ point }: { point: WorkstreamOpenPointItem }) {
  return (
    <EditableRow
      className={cn(ITEM_ROW_CLASS, "flex-wrap items-start gap-x-2 gap-y-1")}
      form={(onDone) => <EditOpenPointForm point={point} onDone={onDone} />}
    >
      {(onEdit) => <ResolvedPointItem point={point} onEdit={onEdit} />}
    </EditableRow>
  )
}

function ResolvedPointItem({
  point,
  onEdit,
}: {
  point: WorkstreamOpenPointItem
  onEdit: () => void
}) {
  const [reopening, startReopen] = useTransition()
  const { deleting, remove } = useDeleteItem(
    () => deleteOpenPointAction(point.id),
    "Point résolu supprimé",
  )

  function reopen() {
    startReopen(async () => {
      const result = await reopenOpenPointAction(point.id).catch(() => null)
      if (result?.ok) toast.success("Point rouvert")
      else toast.error(OPEN_POINT_CHANGE_ERROR_TOASTS[result?.message ?? "unknown_error"])
    })
  }

  return (
    <>
      <RESOLVED_POINT_ICON className="mt-0.5 size-4 shrink-0 text-success" />
      <div className="flex min-w-40 flex-1 flex-col gap-0.5">
        <span className="text-muted-foreground line-through">{point.text}</span>
        {point.resolution ? <span>{point.resolution}</span> : null}
      </div>
      <div className="ml-auto flex shrink-0 items-start gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="-my-0.5"
          disabled={reopening}
          onClick={reopen}
        >
          Rouvrir
        </Button>
        <span className="py-0.5 text-xs text-muted-foreground tabular-nums">
          {formatDateOnly(point.openedOn)} → {formatDateOnly(point.resolvedOn)}
        </span>
        <RowActions subject={point.text} deleting={deleting} onEdit={onEdit} onDelete={remove} />
      </div>
    </>
  )
}

function EditOpenPointForm({
  point,
  onDone,
}: {
  point: WorkstreamOpenPointItem
  onDone: () => void
}) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(
    updateOpenPointAction.bind(null, point.id),
    initialOpenPointFormState,
  )
  // `<form action>` réinitialiserait les champs après une erreur de validation.
  const handleSubmit = useFormActionSubmit(formAction)
  const [openedOn, setOpenedOn] = useState<Date | undefined>(() => dateOnlyToLocal(point.openedOn))
  // Un point résolu ne s'ouvre pas après sa résolution.
  const [latestOpenedOn] = useState(() =>
    point.resolvedOn ? dateOnlyToLocal(point.resolvedOn) : localToday(new Date()),
  )

  useSaveFeedback(state, {
    saved: "Point mis à jour",
    onSaved: onDone,
    gone: { code: "open_point_not_found", toast: OPEN_POINT_GONE_TOAST },
  })

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone} className="py-1.5">
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <FieldInput
            id={`${formId}-text`}
            name="text"
            aria-label="Point ouvert"
            defaultValue={point.text}
            errors={state.errors.text}
          />
        </div>
        <DateField
          id={`${formId}-openedOn`}
          name="openedOn"
          aria-label="Depuis"
          value={openedOn}
          onChange={setOpenedOn}
          disabled={{ after: latestOpenedOn }}
          required
          errors={state.errors.openedOn}
        />
      </div>
    </InlineForm>
  )
}

function AddOpenPointForm({ workstreamId }: { workstreamId: WorkstreamId }) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(
    addOpenPointAction.bind(null, workstreamId),
    initialOpenPointFormState,
  )
  const handleSubmit = useFormActionSubmit(formAction)
  // Contrôlés : sans reset du formulaire, la saisie ne se vide qu'une fois le point enregistré.
  const [text, setText] = useState("")
  const [today] = useState(() => localToday(new Date()))
  const [openedOn, setOpenedOn] = useState<Date | undefined>(today)

  useSaveFeedback(state, {
    saved: "Point ouvert ajouté",
    onSaved: () => {
      setText("")
      setOpenedOn(today)
    },
    gone: { code: "workstream_not_found", toast: WORKSTREAM_GONE_TOAST },
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-2 sm:grid-cols-3">
      <div className="sm:col-span-2">
        <FieldInput
          id={`${formId}-text`}
          name="text"
          aria-label="Nouveau point"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
          placeholder="Ajouter un point ouvert, Entrée pour valider"
          autoComplete="off"
          errors={state.errors.text}
        />
      </div>
      <DateField
        id={`${formId}-openedOn`}
        name="openedOn"
        aria-label="Depuis"
        value={openedOn}
        onChange={setOpenedOn}
        disabled={{ after: today }}
        required
        errors={state.errors.openedOn}
      />
      {/* Sans bouton d'envoi, Entrée ne soumettrait pas le formulaire. */}
      <button type="submit" tabIndex={-1} className="sr-only" disabled={pending}>
        Ajouter le point
      </button>
    </form>
  )
}
