"use client"

import { useActionState, useId, useOptimistic, useState, useTransition } from "react"
import { toast } from "sonner"

import {
  EditableRow,
  InlineForm,
  ITEM_ROW_CLASS,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/missions/workstreams/ItemRow"
import { GroupField } from "@/components/features/admin/missions/workstreams/GroupField"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { FormField } from "@/components/ui/form-field"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { GENERIC_ERROR_TOAST, WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import { formatDateOnly } from "@/lib/date-time"
import type { WorkstreamId } from "@/lib/ids"
import { taskProgressLabel } from "@/lib/missions/workstream-view"
import { taskProgress } from "@/lib/missions/workstreams"
import { safeExternalUrl } from "@/lib/url"
import { cn } from "@/lib/utils"
import {
  addTaskAction,
  deleteTaskAction,
  setTaskDoneAction,
  updateTaskAction,
} from "@/server/actions/workstream-items"
import { initialTaskFormState, type TaskChangeState } from "@/server/actions/workstream-items.types"
import type { WorkstreamDetail, WorkstreamTaskItem } from "@/server/queries/workstreams"

const TASK_GONE_TOAST = "Cette tâche a été supprimée"

const TASK_DONE_ERROR_TOASTS = {
  task_not_found: TASK_GONE_TOAST,
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<Extract<TaskChangeState, { ok: false }>["message"], string>

interface Props {
  workstreamId: WorkstreamId
  // Groupes déjà employés dans le chantier, proposés au champ de groupe.
  groups: readonly string[]
  taskGroups: WorkstreamDetail["taskGroups"]
}

export function WorkstreamTasksBlock({ workstreamId, groups, taskGroups }: Props) {
  return (
    <div className="flex flex-col gap-3">
      {taskGroups.map(({ group, items }) => (
        <div key={group ?? ""} className="flex flex-col gap-1">
          {group === null ? null : (
            <h4 className="flex items-baseline gap-2 text-sm font-medium">
              {group}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {taskProgressLabel(taskProgress(items))}
              </span>
            </h4>
          )}
          <ul className="flex flex-col gap-1">
            {items.map((task) => (
              <TaskRow key={task.id} task={task} groups={groups} />
            ))}
          </ul>
        </div>
      ))}
      <AddTaskForm workstreamId={workstreamId} groups={groups} />
    </div>
  )
}

function TaskRow({ task, groups }: { task: WorkstreamTaskItem; groups: readonly string[] }) {
  return (
    <EditableRow
      className={cn(ITEM_ROW_CLASS, "flex-wrap items-start gap-x-2.5 gap-y-1")}
      form={(onDone) => <EditTaskForm task={task} groups={groups} onDone={onDone} />}
    >
      {(onEdit) => <TaskItem task={task} onEdit={onEdit} />}
    </EditableRow>
  )
}

function TaskItem({ task, onEdit }: { task: WorkstreamTaskItem; onEdit: () => void }) {
  const checkboxId = useId()
  const { deleting, remove } = useDeleteItem(() => deleteTaskAction(task.id), "Tâche supprimée")
  // Coche immédiate, annulée d'elle-même si l'action échoue.
  const [done, setDone] = useOptimistic(task.doneOn !== null)
  const [, startToggle] = useTransition()

  const ticketUrl = safeExternalUrl(task.ticketUrl)

  function toggle(next: boolean) {
    startToggle(async () => {
      setDone(next)
      const result = await setTaskDoneAction(task.id, next).catch(() => null)
      if (!result?.ok) toast.error(TASK_DONE_ERROR_TOASTS[result?.message ?? "unknown_error"])
    })
  }

  return (
    <>
      <Checkbox
        id={checkboxId}
        checked={done}
        className="mt-0.5"
        onCheckedChange={(checked) => {
          toggle(checked === true)
        }}
      />
      <label
        htmlFor={checkboxId}
        className={cn(
          "min-w-40 flex-1 cursor-pointer",
          done && "text-muted-foreground line-through",
        )}
      >
        {task.label}
      </label>
      <div className="ml-auto flex shrink-0 items-start gap-2">
        {task.ticketRef ? (
          ticketUrl ? (
            <Badge variant="outline" className="font-mono" asChild>
              <a href={ticketUrl} target="_blank" rel="noopener noreferrer">
                {task.ticketRef}
              </a>
            </Badge>
          ) : (
            <Badge variant="outline" className="font-mono">
              {task.ticketRef}
            </Badge>
          )
        ) : null}
        {done && task.doneOn ? (
          <span className="py-0.5 text-xs text-muted-foreground tabular-nums">
            {formatDateOnly(task.doneOn)}
          </span>
        ) : null}
        <RowActions subject={task.label} deleting={deleting} onEdit={onEdit} onDelete={remove} />
      </div>
    </>
  )
}

function EditTaskForm({
  task,
  groups,
  onDone,
}: {
  task: WorkstreamTaskItem
  groups: readonly string[]
  onDone: () => void
}) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(
    updateTaskAction.bind(null, task.id),
    initialTaskFormState,
  )
  // `<form action>` réinitialiserait les champs après une erreur de validation.
  const handleSubmit = useFormActionSubmit(formAction)

  useSaveFeedback(state, {
    saved: "Tâche mise à jour",
    onSaved: onDone,
    gone: { code: "task_not_found", toast: TASK_GONE_TOAST },
  })

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone} className="py-1.5">
      <FieldInput
        id={`${formId}-label`}
        name="label"
        aria-label="Libellé"
        defaultValue={task.label}
        errors={state.errors.label}
      />
      <div className="grid gap-2 sm:grid-cols-3">
        <FieldInput
          id={`${formId}-ticketRef`}
          name="ticketRef"
          aria-label="Référence"
          placeholder="Référence"
          defaultValue={task.ticketRef ?? ""}
          errors={state.errors.ticketRef}
        />
        <FieldInput
          id={`${formId}-ticketUrl`}
          name="ticketUrl"
          type="url"
          aria-label="Lien"
          placeholder="Lien"
          defaultValue={task.ticketUrl ?? ""}
          errors={state.errors.ticketUrl}
        />
        <FormField id={`${formId}-group`} errors={state.errors.group}>
          <GroupField
            id={`${formId}-group`}
            name="group"
            groups={groups}
            defaultValue={task.group}
          />
        </FormField>
      </div>
    </InlineForm>
  )
}

function AddTaskForm({
  workstreamId,
  groups,
}: {
  workstreamId: WorkstreamId
  groups: readonly string[]
}) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(
    addTaskAction.bind(null, workstreamId),
    initialTaskFormState,
  )
  const handleSubmit = useFormActionSubmit(formAction)
  // Contrôlé : sans reset du formulaire, le libellé ne se vide qu'une fois la tâche enregistrée.
  const [label, setLabel] = useState("")

  useSaveFeedback(state, {
    saved: "Tâche ajoutée",
    onSaved: () => {
      setLabel("")
    },
    gone: { code: "workstream_not_found", toast: WORKSTREAM_GONE_TOAST },
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-2 sm:grid-cols-2">
      <FieldInput
        id={`${formId}-label`}
        name="label"
        aria-label="Nouvelle tâche"
        value={label}
        onChange={(event) => {
          setLabel(event.target.value)
        }}
        placeholder="Ajouter une tâche, Entrée pour valider"
        autoComplete="off"
        errors={state.errors.label}
      />
      <FormField id={`${formId}-group`} errors={state.errors.group}>
        <GroupField id={`${formId}-group`} name="group" groups={groups} />
      </FormField>
      {/* Deux champs texte : sans bouton d'envoi, Entrée ne soumettrait pas le formulaire. */}
      <button type="submit" tabIndex={-1} className="sr-only" disabled={pending}>
        Ajouter la tâche
      </button>
    </form>
  )
}
