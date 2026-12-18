import type { FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { NoteInput } from "@/lib/schemas/workstream-items"

// Le code « parent introuvable » dépend du porteur des notes : un chantier ou un engagement.
export type NoteFormMessage<TParentGone extends string> =
  TParentGone | "note_not_found" | RecordStaleMessage | "unknown_error"

export type NoteFormState<TParentGone extends string> = FormActionState<
  NoteInput,
  NoteFormMessage<TParentGone>
>
