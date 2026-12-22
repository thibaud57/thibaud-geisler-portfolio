"use client"

import { useActionState, useId, useState } from "react"
import { StickyNote } from "lucide-react"

import {
  EditableRow,
  InlineForm,
  ItemAddForm,
  ItemDate,
  ItemFields,
  ItemLine,
  ItemTextField,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/display/ItemRow"
import { DateField } from "@/components/features/admin/form/DateField"
import { MarkdownContent } from "@/components/markdown/MarkdownContent"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { dateOnlyToLocal, formatDateOnly, localToday } from "@/lib/date-time"
import { INITIAL_FORM_STATE, type DeleteState } from "@/lib/form-state"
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
    <ItemLine
      leading={<StickyNote aria-hidden className="size-4 text-muted-foreground" />}
      end={<ItemDate date={note.date} />}
      actions={
        <RowActions
          subject={`la note du ${formatDateOnly(note.date)}`}
          confirmMessage="Supprimer cette note ?"
          deleting={deleting}
          onEdit={onEdit}
          onDelete={remove}
        />
      }
    >
      <MarkdownContent markdown={note.text} variant="admin" className="min-w-0" />
    </ItemLine>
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
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone}>
      {(actions) => (
        <ItemFields
          main={
            <ItemTextField
              multiline
              id={`${formId}-text`}
              name="text"
              aria-label="Note"
              defaultValue={note.text}
              errors={state.errors.text}
            />
          }
          side={
            <DateField
              id={`${formId}-date`}
              name="date"
              aria-label="Date"
              value={date}
              onChange={setDate}
              required
              errors={state.errors.date}
            />
          }
          actions={actions}
        />
      )}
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
    <ItemAddForm onSubmit={handleSubmit} pending={pending} submitLabel="Ajouter la note">
      {(action) => (
        <ItemFields
          main={
            <ItemTextField
              multiline
              id={`${formId}-text`}
              name="text"
              aria-label="Nouvelle note"
              value={text}
              onChange={(event) => {
                setText(event.target.value)
              }}
              placeholder="Ajouter une note"
              errors={state.errors.text}
            />
          }
          side={
            <DateField
              id={`${formId}-date`}
              name="date"
              aria-label="Date"
              value={date}
              onChange={setDate}
              required
              errors={state.errors.date}
            />
          }
          actions={action}
        />
      )}
    </ItemAddForm>
  )
}
