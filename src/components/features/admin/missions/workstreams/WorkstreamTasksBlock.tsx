"use client"

import { useState, type ReactNode } from "react"
import { ChevronRight, CircleCheck, Plus } from "lucide-react"

import {
  EditableRow,
  ItemLine,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/display/ItemRow"
import { TitledBlock } from "@/components/features/admin/display/TitledBlock"
import {
  NewEpicForm,
  RenameEpicForm,
} from "@/components/features/admin/missions/workstreams/EpicNameForm"
import { TaskList } from "@/components/features/admin/missions/workstreams/TaskList"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { WorkstreamEpicId } from "@/lib/ids"
import { taskProgressLabel } from "@/lib/missions/workstream-view"
import { NO_EPIC_LABEL, taskProgress, WORKSTREAM_FIELD_LABELS } from "@/lib/missions/workstreams"
import { deleteEpicAction } from "@/server/actions/workstream-items"
import type { WorkstreamDetail, WorkstreamEpicDetail } from "@/server/queries/workstreams"

// Les tâches d'un chantier, rangées par epic ; sans aucun epic, une simple liste.
export function WorkstreamTasksBlock({ workstream }: { workstream: WorkstreamDetail }) {
  const { id: workstreamId, epics, looseTasks, taskProgress: progress } = workstream
  const [creating, setCreating] = useState(false)
  // Le dernier epic créé : sa section s'ouvre sur l'ajout de sa première tâche.
  const [createdId, setCreatedId] = useState<WorkstreamEpicId | null>(null)

  return (
    <TitledBlock
      title={WORKSTREAM_FIELD_LABELS.tasks}
      meta={progress.total > 0 ? taskProgressLabel(progress) : undefined}
      action={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setCreating(true)
          }}
        >
          <Plus aria-hidden data-icon="inline-start" />
          Nouvel epic
        </Button>
      }
      count={1}
    >
      <div className="flex min-w-0 flex-col text-sm">
        {creating ? (
          <NewEpicForm
            workstreamId={workstreamId}
            onCreated={setCreatedId}
            onDone={() => {
              setCreating(false)
            }}
          />
        ) : null}
        {epics.length === 0 ? (
          <TaskList workstreamId={workstreamId} epicId={null} tasks={looseTasks} epics={epics} />
        ) : (
          <div className="flex flex-col divide-y divide-border">
            {epics.map((epic) => (
              <EpicSection
                key={epic.id}
                workstream={workstream}
                epic={epic}
                focused={epic.id === createdId && epic.tasks.length === 0}
              />
            ))}
            {looseTasks.length > 0 ? <EpicSection workstream={workstream} epic={null} /> : null}
          </div>
        )}
      </div>
    </TitledBlock>
  )
}

interface EpicSectionProps {
  workstream: WorkstreamDetail
  // null : les tâches sans epic, que rien ne renomme ni ne supprime.
  epic: WorkstreamEpicDetail | null
  focused?: boolean
}

// Un epic fini s'ouvre replié, son état ne change ensuite qu'au clic.
function EpicSection({ workstream, epic, focused }: EpicSectionProps) {
  const { name, tasks } = epic ?? { name: NO_EPIC_LABEL, tasks: workstream.looseTasks }
  const { done, total } = taskProgress(tasks)
  const [open, setOpen] = useState(total === 0 || done < total)
  const count =
    total === 0 ? null : (
      <span className="flex h-5 items-center gap-2 text-xs text-muted-foreground tabular-nums">
        {done === total ? <CircleCheck aria-hidden className="size-4 text-success" /> : null}
        {taskProgressLabel({ done, total })}
      </span>
    )
  const line = { name, open, count }

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="py-1">
      <ul>
        {epic === null ? (
          <EpicLine {...line} />
        ) : (
          <EditableRow form={(onDone) => <RenameEpicForm epic={epic} onDone={onDone} />}>
            {(onEdit) => <EpicItem {...line} epic={epic} onEdit={onEdit} />}
          </EditableRow>
        )}
      </ul>
      {/* Le texte des tâches s'aligne sous le nom de l'epic : largeur du glyphe et son espacement. */}
      <CollapsibleContent className="pt-1 pb-3 pl-7">
        <TaskList
          workstreamId={workstream.id}
          epicId={epic?.id ?? null}
          tasks={tasks}
          epics={workstream.epics}
          focused={focused}
        />
      </CollapsibleContent>
    </Collapsible>
  )
}

interface EpicLineProps {
  name: string
  open: boolean
  count: ReactNode
  actions?: ReactNode
}

function EpicLine({ name, open, count, actions }: EpicLineProps) {
  return (
    <ItemLine end={count} actions={actions}>
      <CollapsibleTrigger className="flex w-full gap-2 rounded-sm text-left font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="flex size-5 shrink-0 items-center justify-center">
          <ChevronRight
            aria-hidden
            data-state={open ? "open" : "closed"}
            className="size-4 text-muted-foreground transition-transform data-[state=open]:rotate-90"
          />
        </span>
        {name}
      </CollapsibleTrigger>
    </ItemLine>
  )
}

function EpicItem({
  epic,
  onEdit,
  ...line
}: Omit<EpicLineProps, "actions"> & { epic: WorkstreamEpicDetail; onEdit: () => void }) {
  const { deleting, remove } = useDeleteItem(() => deleteEpicAction(epic.id), "Epic supprimé")

  return (
    <EpicLine
      {...line}
      actions={
        <RowActions
          subject={`l'epic ${epic.name}`}
          confirmMessage={
            epic.tasks.length === 0
              ? "Supprimer cet epic ?"
              : `Supprimer cet epic ? Ses tâches passent dans « ${NO_EPIC_LABEL} ».`
          }
          deleting={deleting}
          onEdit={onEdit}
          onDelete={remove}
        />
      }
    />
  )
}
