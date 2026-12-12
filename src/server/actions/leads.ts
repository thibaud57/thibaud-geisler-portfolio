"use server"

import "server-only"

import type { StaleError } from "@/lib/record-version"
import { getCurrentUser } from "@/lib/get-current-user"
import { personIdSchema, type PersonId } from "@/lib/ids"
import { leadSchema, type LeadInput } from "@/lib/schemas/lead"
import { stringField } from "@/lib/server-utils"
import {
  createLead as createLeadRecord,
  deleteLead as deleteLeadRecord,
  type LeadDeleteError,
  updateLead as updateLeadRecord,
} from "@/server/crm/leads"
import { revalidatePersonLists } from "@/server/crm/person-guards"
import type { PersonFieldsError } from "@/server/crm/person-write"
import type { DomainResult, Refusable } from "@/server/result"

import {
  collectPersonValues,
  LEAD_WORDING,
  mapPersonFieldsError,
  type PersonFailureMessages,
} from "./_support/person-form"
import { withFormVersion } from "./_support/record-version"
import { deleteEntity, formStateHandlers, saveEntity, type ActionEvents } from "./_support/shared"
import type { LeadFormMessage, LeadDeleteState, LeadFormState } from "./leads.types"

const MESSAGES = {
  conflict: {
    exists: "lead_exists",
    opted_out: "lead_opted_out",
    person_missing: "lead_not_found",
    not_a_lead: "lead_not_found",
    no_lead_role: "lead_not_found",
  },
  locked: "lead_opted_out_locked",
  notFound: "lead_not_found",
} as const satisfies PersonFailureMessages<LeadFormMessage>

function collectValues(formData: FormData): LeadFormState["values"] {
  return {
    ...collectPersonValues(formData),
    origin: stringField(formData, "origin"),
    status: stringField(formData, "status"),
    interest: stringField(formData, "interest"),
    channel: stringField(formData, "channel"),
    budgetPoints: stringField(formData, "budgetPoints"),
    needPoints: stringField(formData, "needPoints"),
    authorityPoints: stringField(formData, "authorityPoints"),
    fitPoints: stringField(formData, "fitPoints"),
  }
}

function saveLead(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  persist: (
    data: LeadInput,
  ) => Promise<DomainResult<{ personId: string }, PersonFieldsError | StaleError>>,
): Promise<LeadFormState> {
  const values = collectValues(formData)

  return saveEntity<LeadInput, LeadFormState, { personId: string }, PersonFieldsError | StaleError>(
    {
      actionName,
      events,
      schema: leadSchema,
      input: values,
      persist,
      successLogFields: (_data, lead) => ({ personId: lead.personId }),
      invalidateCaches: revalidatePersonLists,
      onDomainError: (error) =>
        mapPersonFieldsError<LeadInput, LeadFormMessage>(error, values, MESSAGES, LEAD_WORDING),
      ...formStateHandlers(values),
    },
  )
}

export async function createLead(
  _prevState: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  // Défense en profondeur, hors du try : une Server Action exportée est joignable sans passer par la page.
  await getCurrentUser()

  return saveLead(
    "createLead",
    { success: "lead:created", failure: "lead:create_failed" },
    formData,
    createLeadRecord,
  )
}

export async function updateLead(
  rawPersonId: string,
  _prevState: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  await getCurrentUser()

  const parsedId = personIdSchema.safeParse(rawPersonId)
  if (!parsedId.success) {
    return { ok: false, errors: {}, message: "lead_not_found", values: collectValues(formData) }
  }
  const personId = parsedId.data
  return saveLead(
    "updateLead",
    { success: "lead:updated", failure: "lead:update_failed" },
    formData,
    withFormVersion(formData, (data: LeadInput, version) =>
      updateLeadRecord(personId, data, version),
    ),
  )
}

// Un code ajouté au domaine manque à cette table au typage.
const LEAD_DELETE_REFUSALS = {
  opted_out_locked: { ok: false, errors: {}, message: "lead_opted_out_locked" },
} as const satisfies Record<Refusable<LeadDeleteError>["code"], LeadDeleteState>

export async function deleteLead(rawPersonId: string): Promise<LeadDeleteState> {
  await getCurrentUser()

  return deleteEntity<LeadDeleteState, PersonId, LeadDeleteError>({
    actionName: "deleteLead",
    events: { success: "lead:deleted", failure: "lead:delete_failed" },
    rawId: rawPersonId,
    idSchema: personIdSchema,
    successLogFields: (personId) => ({ personId }),
    run: deleteLeadRecord,
    refuse: ({ code }) => LEAD_DELETE_REFUSALS[code],
    invalidateCaches: revalidatePersonLists,
    onSuccess: () => ({ ok: true, errors: {}, message: null }),
    onUnknownError: () => ({ ok: false, errors: {}, message: "unknown_error" }),
  })
}
