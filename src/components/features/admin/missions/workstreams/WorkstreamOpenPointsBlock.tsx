"use client"

import { useActionState, useId, useState } from "react"
import { toast } from "sonner"

import {
  CheckLine,
  EditableRow,
  InlineForm,
  ItemAddForm,
  ItemFields,
  ItemTextField,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/display/ItemRow"
import { DateField } from "@/components/features/admin/form/DateField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { GENERIC_ERROR_TOAST, WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import { dateOnlyToLocal, localToday } from "@/lib/date-time"
import type { WorkstreamId } from "@/lib/ids"
import {
  addOpenPointAction,
  deleteOpenPointAction,
  reopenOpenPointAction,
  resolveOpenPointAction,
  updateOpenPointAction,
} from "@/server/actions/workstream-items"
import {
  initialOpenPointFormState,
  type OpenPointChangeState,
} from "@/server/actions/workstream-items.types"
import type { WorkstreamDetail, WorkstreamOpenPointItem } from "@/server/queries/workstreams"

const OPEN_POINT_GONE_TOAST = "Ce point a été supprimé"

const OPEN_POINT_CHANGE_ERROR_TOASTS = {
  open_point_not_found: OPEN_POINT_GONE_TOAST,
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<Extract<OpenPointChangeState, { ok: false }>["message"], string>

interface Props {
  workstreamId: WorkstreamId
  openPoints: WorkstreamDetail["openPoints"]
  resolvedPoints: WorkstreamDetail["resolvedPoints"]
}

// Une seule liste, comme les tâches : les points encore ouverts d'abord, les résolus barrés à la suite.
export function WorkstreamOpenPointsBlock({ workstreamId, openPoints, resolvedPoints }: Props) {
  const points = [...openPoints, ...resolvedPoints]
  return (
    <div className="flex flex-col gap-3">
      {points.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {points.map((point) => (
            <OpenPointRow key={point.id} point={point} />
          ))}
        </ul>
      ) : null}
      <AddOpenPointForm workstreamId={workstreamId} />
    </div>
  )
}

function OpenPointRow({ point }: { point: WorkstreamOpenPointItem }) {
  return (
    <EditableRow form={(onDone) => <EditOpenPointForm point={point} onDone={onDone} />}>
      {(onEdit) => <OpenPointItem point={point} onEdit={onEdit} />}
    </EditableRow>
  )
}

function OpenPointItem({ point, onEdit }: { point: WorkstreamOpenPointItem; onEdit: () => void }) {
  const { deleting, remove } = useDeleteItem(
    () => deleteOpenPointAction(point.id),
    "Point ouvert supprimé",
  )

  async function toggle(resolved: boolean) {
    const change = resolved ? resolveOpenPointAction : reopenOpenPointAction
    const result = await change(point.id).catch(() => null)
    if (!result?.ok) toast.error(OPEN_POINT_CHANGE_ERROR_TOASTS[result?.message ?? "unknown_error"])
  }

  return (
    <CheckLine
      label={point.text}
      detail={point.resolution}
      checkedOn={point.resolvedOn}
      pendingOn={point.openedOn}
      onToggle={toggle}
      actions={
        <RowActions
          subject={point.text}
          confirmMessage="Supprimer ce point ouvert ?"
          deleting={deleting}
          onEdit={onEdit}
          onDelete={remove}
        />
      }
    />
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
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone}>
      {(actions) => (
        <>
          <ItemFields
            main={
              <ItemTextField
                id={`${formId}-text`}
                name="text"
                aria-label="Point ouvert"
                defaultValue={point.text}
                errors={state.errors.text}
              />
            }
            side={
              <DateField
                id={`${formId}-openedOn`}
                name="openedOn"
                aria-label="Ouvert le"
                value={openedOn}
                onChange={setOpenedOn}
                disabled={{ after: latestOpenedOn }}
                required
                errors={state.errors.openedOn}
              />
            }
            actions={point.resolvedOn ? undefined : actions}
          />
          {point.resolvedOn ? (
            <ItemFields
              main={
                <ItemTextField
                  id={`${formId}-resolution`}
                  name="resolution"
                  aria-label="Résolution"
                  placeholder="Comment le point a été résolu"
                  defaultValue={point.resolution ?? ""}
                  errors={state.errors.resolution}
                />
              }
              actions={actions}
            />
          ) : null}
        </>
      )}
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
    <ItemAddForm onSubmit={handleSubmit} pending={pending} submitLabel="Ajouter le point">
      {(action) => (
        <ItemFields
          main={
            <ItemTextField
              id={`${formId}-text`}
              name="text"
              aria-label="Nouveau point"
              value={text}
              onChange={(event) => {
                setText(event.target.value)
              }}
              placeholder="Ajouter un point ouvert"
              errors={state.errors.text}
            />
          }
          side={
            <DateField
              id={`${formId}-openedOn`}
              name="openedOn"
              aria-label="Ouvert le"
              value={openedOn}
              onChange={setOpenedOn}
              disabled={{ after: today }}
              required
              errors={state.errors.openedOn}
            />
          }
          actions={action}
        />
      )}
    </ItemAddForm>
  )
}
