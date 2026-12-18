"use server"

import "server-only"

import { revalidatePath } from "next/cache"

import { ADMIN_HISTORY_PATH, engagementPagePath } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import { zonedToday } from "@/lib/date-time"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  engagementNoteIdSchema,
  opportunityIdSchema,
  type EngagementNoteId,
  type OpportunityId,
} from "@/lib/ids"
import {
  engagementJournalInputSchema,
  type EngagementJournalInput,
} from "@/lib/schemas/engagement-journal"
import type { NoteInput } from "@/lib/schemas/workstream-items"
import { stringField } from "@/lib/server-utils"
import {
  addEngagementNote,
  deleteEngagementJournal,
  deleteEngagementNote,
  saveEngagementJournal,
  updateEngagementNote,
  type EngagementJournalError,
  type NoteWriteError,
} from "@/server/crm/engagement-journals"
import type { NotFound } from "@/server/result"

import { collectNoteValues, saveNote } from "./_support/note-save"
import { withFormVersion } from "./_support/record-version"
import {
  deleteEntity,
  deleteResult,
  domainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  EngagementJournalFormMessage,
  EngagementJournalFormState,
  EngagementNoteFormMessage,
  EngagementNoteFormState,
} from "./engagements.types"

function invalidateEngagement(id: OpportunityId): void {
  revalidatePath(ADMIN_HISTORY_PATH)
  revalidatePath(engagementPagePath(id))
}

// Une note se retrouve sans l'identifiant de son engagement, un id illisible n'en désigne aucun : toute l'Historique est invalidée.
function invalidateHistory(): void {
  revalidatePath(ADMIN_HISTORY_PATH, "layout")
}

function collectJournalValues(formData: FormData): EngagementJournalFormState["values"] {
  return {
    exitRole: stringField(formData, "exitRole"),
    endMonth: stringField(formData, "endMonth"),
    details: stringField(formData, "details"),
  }
}

const journalFailure = domainFailure<EngagementJournalInput, EngagementJournalFormMessage>

function mapJournalError(
  error: Exclude<EngagementJournalError, { code: "stale" }>,
  values: EngagementJournalFormState["values"],
) {
  switch (error.code) {
    case "not_found":
    case "not_engagement":
      return journalFailure(values, {}, "engagement_not_found", true)
    case "end_on_freelance":
      return journalFailure(
        values,
        { endMonth: ["La fin d'une mission vient de ses phases"] },
        null,
      )
    case "end_before_start":
      return journalFailure(values, { endMonth: ["Le mois de fin suit le démarrage"] }, null)
    default:
      return assertNever(error)
  }
}

export async function saveEngagementJournalAction(
  rawId: string,
  _prevState: EngagementJournalFormState,
  formData: FormData,
): Promise<EngagementJournalFormState> {
  await getCurrentUser()

  const values = collectJournalValues(formData)
  const parsedId = parseIdOrNotFound(
    opportunityIdSchema,
    rawId,
    () => journalFailure(values, {}, "engagement_not_found", true),
    invalidateHistory,
  )
  if (!parsedId.ok) return parsedId.state
  const id = parsedId.id

  return saveEntity<
    EngagementJournalInput,
    EngagementJournalFormState,
    { id: OpportunityId },
    EngagementJournalError
  >({
    actionName: "saveEngagementJournal",
    events: {
      success: "engagement_journal:saved",
      failure: "engagement_journal:save_failed",
    },
    schema: engagementJournalInputSchema,
    input: values,
    persist: withFormVersion(formData, (data: EngagementJournalInput, version) =>
      saveEngagementJournal(id, data, version),
    ),
    successLogFields: () => ({ id }),
    invalidateCaches: () => {
      invalidateEngagement(id)
    },
    onDomainError: (error) => mapJournalError(error, values),
    ...formStateHandlers(values),
  })
}

export async function deleteEngagementJournalAction(rawId: string): Promise<DeleteState> {
  await getCurrentUser()

  const parsedId = opportunityIdSchema.safeParse(rawId)

  return deleteEntity<DeleteState, OpportunityId, NotFound>({
    ...deleteResult(() => {
      if (parsedId.success) invalidateEngagement(parsedId.data)
    }),
    actionName: "deleteEngagementJournal",
    events: {
      success: "engagement_journal:deleted",
      failure: "engagement_journal:delete_failed",
    },
    rawId,
    idSchema: opportunityIdSchema,
    successLogFields: (id) => ({ id }),
    run: deleteEngagementJournal,
  })
}

const noteFailure = domainFailure<NoteInput, EngagementNoteFormMessage>

export async function addEngagementNoteAction(
  rawId: string,
  _prevState: EngagementNoteFormState,
  formData: FormData,
): Promise<EngagementNoteFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    opportunityIdSchema,
    rawId,
    () => noteFailure(collectNoteValues(formData), {}, "engagement_not_found", true),
    invalidateHistory,
  )
  if (!parsedId.ok) return parsedId.state
  const opportunityId = parsedId.id

  return saveNote({
    actionName: "addEngagementNote",
    events: { success: "engagement_note:created", failure: "engagement_note:create_failed" },
    formData,
    persist: (data) => addEngagementNote(opportunityId, data, zonedToday(new Date())),
    successLogFields: (written: { id: EngagementNoteId }) => ({ id: written.id, opportunityId }),
    invalidateCaches: () => {
      invalidateEngagement(opportunityId)
    },
    messageOf: (): EngagementNoteFormMessage => "engagement_not_found",
  })
}

export async function updateEngagementNoteAction(
  id: string,
  _prevState: EngagementNoteFormState,
  formData: FormData,
): Promise<EngagementNoteFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    engagementNoteIdSchema,
    id,
    () => noteFailure(collectNoteValues(formData), {}, "note_not_found", true),
    invalidateHistory,
  )
  if (!parsedId.ok) return parsedId.state
  const noteId = parsedId.id

  return saveNote({
    actionName: "updateEngagementNote",
    events: { success: "engagement_note:updated", failure: "engagement_note:update_failed" },
    formData,
    persist: (data) => updateEngagementNote(noteId, data),
    successLogFields: () => ({ id: noteId }),
    invalidateCaches: invalidateHistory,
    messageOf: (): EngagementNoteFormMessage => "note_not_found",
  })
}

export async function deleteEngagementNoteAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, EngagementNoteId, NoteWriteError>({
    ...deleteResult(invalidateHistory),
    actionName: "deleteEngagementNote",
    events: {
      success: "engagement_note:deleted",
      failure: "engagement_note:delete_failed",
    },
    rawId: id,
    idSchema: engagementNoteIdSchema,
    successLogFields: (noteId) => ({ id: noteId }),
    run: deleteEngagementNote,
    // L'engagement n'est plus accepté : la note n'est plus listée, le bloc de notes n'a pas de refus nommé à rendre.
    refuse: () => ({ ok: false, message: "unknown_error" }),
  })
}
