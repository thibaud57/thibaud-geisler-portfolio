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
import { OptionSelect } from "@/components/features/admin/form/OptionSelect"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { EPIC_GONE_TOAST, GENERIC_ERROR_TOAST, WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import type { WorkstreamEpicId, WorkstreamId } from "@/lib/ids"
import { NO_EPIC_LABEL } from "@/lib/missions/workstreams"
import {
  addTaskAction,
  deleteTaskAction,
  setTaskDoneAction,
  updateTaskAction,
} from "@/server/actions/workstream-items"
import {
  initialTaskFormState,
  type TaskChangeState,
  type TaskFormState,
} from "@/server/actions/workstream-items.types"
import type { WorkstreamEpicItem, WorkstreamTaskItem } from "@/server/queries/workstreams"

const TASK_GONE_TOAST = "Cette tâche a été supprimée"

const TASK_DONE_ERROR_TOASTS = {
  task_not_found: TASK_GONE_TOAST,
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<Extract<TaskChangeState, { ok: false }>["message"], string>

const TASK_MESSAGES = { epic_not_found: EPIC_GONE_TOAST } as const

interface Props {
  workstreamId: WorkstreamId
  epicId: WorkstreamEpicId | null
  tasks: readonly WorkstreamTaskItem[]
  // Ceux du chantier, au choix d'une tâche qu'on modifie.
  epics: readonly WorkstreamEpicItem[]
  // L'epic vient d'être créé : sa première tâche se saisit aussitôt.
  focused?: boolean
}

export function TaskList({ workstreamId, epicId, tasks, epics, focused }: Props) {
  return (
    <div className="flex flex-col gap-3">
      {tasks.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {tasks.map((task) => (
            <EditableRow
              key={task.id}
              form={(onDone) => <EditTaskForm task={task} epics={epics} onDone={onDone} />}
            >
              {(onEdit) => <TaskItem task={task} onEdit={onEdit} />}
            </EditableRow>
          ))}
        </ul>
      ) : null}
      <AddTaskForm workstreamId={workstreamId} epicId={epicId} focused={focused} />
    </div>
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

// La tâche s'ajoute à l'epic dont la section porte le champ : rien à choisir.
function AddTaskForm({
  workstreamId,
  epicId,
  focused,
}: Pick<Props, "workstreamId" | "epicId" | "focused">) {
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
    messages: TASK_MESSAGES,
    gone: { code: "workstream_not_found", toast: WORKSTREAM_GONE_TOAST },
  })

  return (
    <ItemAddForm
      onSubmit={handleSubmit}
      pending={pending}
      submitLabel="Ajouter la tâche"
      focused={focused}
    >
      {(action) => (
        <>
          <input type="hidden" name="epicId" value={epicId ?? ""} />
          <ItemFields
            main={
              <ItemTextField
                id={`${formId}-label`}
                name="label"
                aria-label="Nouvelle tâche"
                placeholder="Ajouter une tâche"
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value)
                }}
                errors={state.errors.label}
              />
            }
            actions={action}
          />
        </>
      )}
    </ItemAddForm>
  )
}

function EditTaskForm({
  task,
  epics,
  onDone,
}: {
  task: WorkstreamTaskItem
  epics: Props["epics"]
  onDone: () => void
}) {
  const formId = useId()
  const [state, formAction, pending] = useActionState<TaskFormState, FormData>(
    async (prevState, formData) => {
      const saved = await updateTaskAction(task.id, prevState, formData)
      // Rangée dans un autre epic, la tâche change de liste et ce formulaire se démonte aussitôt.
      if (saved.ok) toast.success("Tâche mise à jour")
      return saved
    },
    initialTaskFormState,
  )
  // `<form action>` réinitialiserait les champs après une erreur de validation.
  const handleSubmit = useFormActionSubmit(formAction)

  useSaveFeedback(state, {
    onSaved: onDone,
    messages: TASK_MESSAGES,
    gone: { code: "task_not_found", toast: TASK_GONE_TOAST },
  })

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone}>
      {(actions) => (
        <ItemFields
          main={
            <ItemTextField
              id={`${formId}-label`}
              name="label"
              aria-label="Libellé"
              defaultValue={task.label}
              errors={state.errors.label}
            />
          }
          side={
            <OptionSelect
              name="epicId"
              aria-label="Epic"
              options={epics.map((epic) => epic.id)}
              labels={Object.fromEntries(epics.map((epic) => [epic.id, epic.name]))}
              noneLabel={NO_EPIC_LABEL}
              defaultValue={task.epicId}
            />
          }
          actions={actions}
        />
      )}
    </InlineForm>
  )
}
