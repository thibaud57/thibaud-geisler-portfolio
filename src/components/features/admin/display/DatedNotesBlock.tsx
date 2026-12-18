"use client"

import { useActionState, useId, useState } from "react"

import {
  EditableRow,
  InlineForm,
  ITEM_ROW_CLASS,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/display/ItemRow"
import { DateField } from "@/components/features/admin/form/DateField"
import { TextareaField } from "@/components/features/admin/form/TextareaField"
import { MarkdownContent } from "@/components/markdown/MarkdownContent"
import { Button } from "@/components/ui/button"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { dateOnlyToLocal, formatDateOnly, localToday } from "@/lib/date-time"
import { INITIAL_FORM_STATE, type DeleteState } from "@/lib/form-state"
import { cn } from "@/lib/utils"
import type { NoteFormState } from "@/server/actions/_support/note-form-state"

const NOTE_GONE_TOAST = "Cette note a été supprimée"

interface DatedNote {
  id: string
  date: Date
  text: string
}

type NoteAction<TParentGone extends string> = (
  prev: NoteFormState<TParentGone>,
  formData: FormData,
) => Promise<NoteFormState<TParentGone>>

interface Props<TParentGone extends string> {
  notes: readonly DatedNote[]
  addAction: NoteAction<TParentGone>
  updateAction: (id: string) => NoteAction<TParentGone>
  deleteAction: (id: string) => Promise<DeleteState>
  // Code et toast du parent (chantier, engagement) supprimé pendant la saisie.
  parentGone: { code: TParentGone; toast: string }
}

type NoteActions<TParentGone extends string> = Pick<
  Props<TParentGone>,
  "updateAction" | "deleteAction"
>

export function DatedNotesBlock<TParentGone extends string>({
  notes,
  addAction,
  updateAction,
  deleteAction,
  parentGone,
}: Props<TParentGone>) {
  return (
    <div className="flex flex-col gap-3">
      {notes.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {notes.map((note) => (
            <NoteRow
              key={note.id}
              note={note}
              updateAction={updateAction}
              deleteAction={deleteAction}
            />
          ))}
        </ul>
      ) : null}
      <AddNoteForm action={addAction} parentGone={parentGone} />
    </div>
  )
}

function NoteRow<TParentGone extends string>({
  note,
  updateAction,
  deleteAction,
}: { note: DatedNote } & NoteActions<TParentGone>) {
  return (
    <EditableRow
      className={cn(ITEM_ROW_CLASS, "items-start gap-3")}
      form={(onDone) => <EditNoteForm note={note} action={updateAction(note.id)} onDone={onDone} />}
    >
      {(onEdit) => <NoteItem note={note} deleteAction={deleteAction} onEdit={onEdit} />}
    </EditableRow>
  )
}

function NoteItem({
  note,
  deleteAction,
  onEdit,
}: {
  note: DatedNote
  deleteAction: (id: string) => Promise<DeleteState>
  onEdit: () => void
}) {
  const { deleting, remove } = useDeleteItem(() => deleteAction(note.id), "Note supprimée")

  return (
    <>
      <span className="w-20 shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums">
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

function EditNoteForm<TParentGone extends string>({
  note,
  action,
  onDone,
}: {
  note: DatedNote
  action: NoteAction<TParentGone>
  onDone: () => void
}) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(action, INITIAL_FORM_STATE)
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

function AddNoteForm<TParentGone extends string>({
  action,
  parentGone,
}: {
  action: NoteAction<TParentGone>
  parentGone: Props<TParentGone>["parentGone"]
}) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(action, INITIAL_FORM_STATE)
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
    gone: parentGone,
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-2">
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
      <div className="flex items-start justify-between gap-2">
        <DateField
          id={`${formId}-date`}
          name="date"
          aria-label="Date"
          value={date}
          onChange={setDate}
          required
          errors={state.errors.date}
          className="w-40"
        />
        <Button type="submit" size="sm" disabled={pending}>
          Ajouter
        </Button>
      </div>
    </form>
  )
}
