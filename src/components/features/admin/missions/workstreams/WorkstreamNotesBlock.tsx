"use client"

import { useActionState, useId, useState } from "react"

import {
  EditableRow,
  InlineForm,
  ITEM_ROW_CLASS,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/missions/workstreams/ItemRow"
import { DateField } from "@/components/features/admin/form/DateField"
import { TextareaField } from "@/components/features/admin/form/TextareaField"
import { MarkdownContent } from "@/components/markdown/MarkdownContent"
import { Button } from "@/components/ui/button"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import { dateOnlyToLocal, formatDateOnly, localToday } from "@/lib/date-time"
import type { WorkstreamId } from "@/lib/ids"
import { cn } from "@/lib/utils"
import {
  addNoteAction,
  deleteNoteAction,
  updateNoteAction,
} from "@/server/actions/workstream-items"
import { initialNoteFormState } from "@/server/actions/workstream-items.types"
import type { WorkstreamDetail, WorkstreamNoteItem } from "@/server/queries/workstreams"

const NOTE_GONE_TOAST = "Cette note a été supprimée"

interface Props {
  workstreamId: WorkstreamId
  notes: WorkstreamDetail["notes"]
}

export function WorkstreamNotesBlock({ workstreamId, notes }: Props) {
  return (
    <div className="flex flex-col gap-3">
      {notes.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {notes.map((note) => (
            <NoteRow key={note.id} note={note} />
          ))}
        </ul>
      ) : null}
      <AddNoteForm workstreamId={workstreamId} />
    </div>
  )
}

function NoteRow({ note }: { note: WorkstreamNoteItem }) {
  return (
    <EditableRow
      className={cn(ITEM_ROW_CLASS, "items-start gap-3")}
      form={(onDone) => <EditNoteForm note={note} onDone={onDone} />}
    >
      {(onEdit) => <NoteItem note={note} onEdit={onEdit} />}
    </EditableRow>
  )
}

function NoteItem({ note, onEdit }: { note: WorkstreamNoteItem; onEdit: () => void }) {
  const { deleting, remove } = useDeleteItem(() => deleteNoteAction(note.id), "Note supprimée")

  return (
    <>
      <span className="w-20 shrink-0 pt-0.5 font-mono text-xs text-muted-foreground">
        {formatDateOnly(note.date)}
      </span>
      <MarkdownContent markdown={note.text} variant="admin" className="min-w-0 flex-1" />
      <RowActions
        subject={`la note du ${formatDateOnly(note.date)}`}
        deleting={deleting}
        onEdit={onEdit}
        onDelete={remove}
      />
    </>
  )
}

function EditNoteForm({ note, onDone }: { note: WorkstreamNoteItem; onDone: () => void }) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(
    updateNoteAction.bind(null, note.id),
    initialNoteFormState,
  )
  // `<form action>` réinitialiserait les champs après une erreur de validation.
  const handleSubmit = useFormActionSubmit(formAction)
  const [date, setDate] = useState<Date | undefined>(() => dateOnlyToLocal(note.date))

  useSaveFeedback(state, {
    saved: "Note mise à jour",
    onSaved: onDone,
    gone: { code: "note_not_found", toast: NOTE_GONE_TOAST },
  })

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone} className="py-1.5">
      <div className="grid gap-2 sm:grid-cols-3">
        <DateField
          id={`${formId}-date`}
          name="date"
          aria-label="Date"
          value={date}
          onChange={setDate}
          required
          errors={state.errors.date}
        />
        <div className="sm:col-span-2">
          <TextareaField
            id={`${formId}-text`}
            name="text"
            aria-label="Note"
            defaultValue={note.text}
            errors={state.errors.text}
          />
        </div>
      </div>
    </InlineForm>
  )
}

function AddNoteForm({ workstreamId }: { workstreamId: WorkstreamId }) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(
    addNoteAction.bind(null, workstreamId),
    initialNoteFormState,
  )
  const handleSubmit = useFormActionSubmit(formAction)
  // Contrôlés : sans reset du formulaire, la saisie ne se vide qu'une fois la note enregistrée.
  const [date, setDate] = useState<Date | undefined>(() => localToday(new Date()))
  const [text, setText] = useState("")

  useSaveFeedback(state, {
    saved: "Note ajoutée",
    onSaved: () => {
      setText("")
      setDate(localToday(new Date()))
    },
    gone: { code: "workstream_not_found", toast: WORKSTREAM_GONE_TOAST },
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <DateField
          id={`${formId}-date`}
          name="date"
          aria-label="Date"
          value={date}
          onChange={setDate}
          required
          errors={state.errors.date}
        />
        <div className="sm:col-span-2">
          <TextareaField
            id={`${formId}-text`}
            name="text"
            aria-label="Nouvelle note"
            value={text}
            onChange={(event) => {
              setText(event.target.value)
            }}
            placeholder="Ajouter une note…"
            errors={state.errors.text}
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending}>
          Ajouter
        </Button>
      </div>
    </form>
  )
}
