import type { FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { EngagementJournalInput } from "@/lib/schemas/engagement-journal"

import type { NoteFormMessage, NoteFormState } from "./_support/note-form-state"

export type EngagementJournalFormMessage =
  "engagement_not_found" | RecordStaleMessage | "unknown_error"

export type EngagementJournalFormState = FormActionState<
  EngagementJournalInput,
  EngagementJournalFormMessage
>

export type EngagementNoteFormMessage = NoteFormMessage<"engagement_not_found">
export type EngagementNoteFormState = NoteFormState<"engagement_not_found">
