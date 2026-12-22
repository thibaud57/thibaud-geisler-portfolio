"use client"

import { useActionState, useId } from "react"
import { toast } from "sonner"

import { AddGroupedItemForm } from "@/components/features/admin/missions/workstreams/AddGroupedItemForm"
import {
  CheckLine,
  EditableRow,
  InlineForm,
  ItemFields,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/display/ItemRow"
import {
  GroupedItemFields,
  GroupHeading,
} from "@/components/features/admin/missions/workstreams/GroupedItemFields"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { Badge } from "@/components/ui/badge"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"
import type { WorkstreamId } from "@/lib/ids"
import { taskProgressLabel } from "@/lib/missions/workstream-view"
import { taskProgress } from "@/lib/missions/workstreams"
import { safeExternalUrl } from "@/lib/url"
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
      {taskGroups.length > 0 ? (
        // Une seule liste, titres compris : une ligne qui change de groupe reste montée, sa saisie avec elle.
        <ul className="flex flex-col gap-1">
          {taskGroups.flatMap(({ group, items }) => [
            group === null ? null : (
              <GroupHeading
                key={`group-${group}`}
                name={group}
                meta={taskProgressLabel(taskProgress(items))}
              />
            ),
            ...items.map((task) => <TaskRow key={task.id} task={task} groups={groups} />),
          ])}
        </ul>
      ) : null}
      <AddGroupedItemForm
        workstreamId={workstreamId}
        groups={groups}
        action={addTaskAction}
        initialState={initialTaskFormState}
        copy={{
          ariaLabel: "Nouvelle tâche",
          placeholder: "Ajouter une tâche",
          submitLabel: "Ajouter la tâche",
          saved: "Tâche ajoutée",
        }}
      />
    </div>
  )
}

function TaskRow({ task, groups }: { task: WorkstreamTaskItem; groups: readonly string[] }) {
  return (
    <EditableRow form={(onDone) => <EditTaskForm task={task} groups={groups} onDone={onDone} />}>
      {(onEdit) => <TaskItem task={task} onEdit={onEdit} />}
    </EditableRow>
  )
}

function TaskItem({ task, onEdit }: { task: WorkstreamTaskItem; onEdit: () => void }) {
  const { deleting, remove } = useDeleteItem(() => deleteTaskAction(task.id), "Tâche supprimée")

  async function toggle(next: boolean) {
    const result = await setTaskDoneAction(task.id, next).catch(() => null)
    if (!result?.ok) toast.error(TASK_DONE_ERROR_TOASTS[result?.message ?? "unknown_error"])
  }

  return (
    <CheckLine
      label={task.label}
      checkedOn={task.doneOn}
      onToggle={toggle}
      extra={<TicketBadge task={task} />}
      actions={
        <RowActions
          subject={task.label}
          confirmMessage="Supprimer cette tâche ?"
          deleting={deleting}
          onEdit={onEdit}
          onDelete={remove}
        />
      }
    />
  )
}

function TicketBadge({ task }: { task: WorkstreamTaskItem }) {
  if (!task.ticketRef) return null
  const ticketUrl = safeExternalUrl(task.ticketUrl)
  return ticketUrl ? (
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
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone}>
      {(actions) => (
        <>
          <GroupedItemFields
            formId={formId}
            label={{ "aria-label": "Libellé", defaultValue: task.label }}
            groups={groups}
            defaultGroup={task.group}
            errors={state.errors}
          />
          <ItemFields
            main={
              <FieldInput
                id={`${formId}-ticketUrl`}
                name="ticketUrl"
                type="url"
                aria-label="Lien du ticket"
                placeholder="Lien du ticket"
                defaultValue={task.ticketUrl ?? ""}
                errors={state.errors.ticketUrl}
              />
            }
            side={
              <FieldInput
                id={`${formId}-ticketRef`}
                name="ticketRef"
                aria-label="Référence"
                placeholder="Référence"
                defaultValue={task.ticketRef ?? ""}
                errors={state.errors.ticketRef}
              />
            }
            actions={actions}
          />
        </>
      )}
    </InlineForm>
  )
}
