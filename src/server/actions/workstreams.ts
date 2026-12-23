"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { zonedToday } from "@/lib/date-time"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { opportunityIdSchema, workstreamIdSchema, type WorkstreamId } from "@/lib/ids"
import {
  workstreamFormSchema,
  workstreamStatusChangeSchema,
  type WorkstreamFormInput,
  type WorkstreamInput,
} from "@/lib/schemas/workstream"
import { optionalStringField, stringField, stringValues } from "@/lib/server-utils"
import type { LinkChanges } from "@/server/missions/workstream-links"
import {
  createWorkstream,
  deleteWorkstream,
  setWorkstreamStatus,
  updateWorkstream,
  type WorkstreamWriteError,
} from "@/server/missions/workstreams"
import type { DomainResult, NotFound } from "@/server/result"

import { invalidateMissionCaches } from "./_support/mission-caches"
import { withFormVersion } from "./_support/record-version"
import {
  type ActionEvents,
  changeEntity,
  changeFailure,
  deleteEntity,
  deleteResult,
  domainFailure,
  type DomainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  WorkstreamFormMessage,
  WorkstreamFormState,
  WorkstreamStatusState,
} from "./workstreams.types"

function collectValues(formData: FormData): WorkstreamFormState["values"] {
  return {
    title: stringField(formData, "title"),
    // Absent : à la création le statut par défaut, à la modification le statut en place.
    status: optionalStringField(formData, "status"),
    priority: stringField(formData, "priority"),
    types: stringValues(formData, "types"),
    estimatedDays: stringField(formData, "estimatedDays"),
    takenOn: stringField(formData, "takenOn"),
    details: stringField(formData, "details"),
    links: stringValues(formData, "links"),
    knownLinks: stringValues(formData, "knownLinks"),
  }
}

// Ce que le formulaire a changé, pas l'ensemble des liens : celui qu'un agent a posé entre-temps reste.
function splitLinks({ links, knownLinks, ...input }: WorkstreamFormInput): {
  input: WorkstreamInput
  links: LinkChanges
} {
  return {
    input,
    links: {
      added: links.filter((id) => !knownLinks.includes(id)),
      removed: knownLinks.filter((id) => !links.includes(id)),
    },
  }
}

const failure = domainFailure<WorkstreamFormInput, WorkstreamFormMessage>

type MissingTarget = "opportunity_not_found" | "workstream_not_found"

// `not_found` désigne l'opportunité à la création, le chantier ensuite.
function mapDomainError(
  error: WorkstreamWriteError,
  values: WorkstreamFormState["values"],
  notFound: MissingTarget,
): DomainFailure<WorkstreamFormState> {
  switch (error.code) {
    case "not_found":
      return failure(values, {}, notFound, true)
    case "opportunity_not_accepted":
      return failure(values, {}, "opportunity_not_accepted", true)
    case "stale":
      return failure(values, {}, "record_stale")
    default:
      return assertNever(error)
  }
}

function saveWorkstream(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  notFound: MissingTarget,
  persist: (
    data: WorkstreamFormInput,
  ) => Promise<DomainResult<{ id: WorkstreamId }, WorkstreamWriteError>>,
  successLogFields: (written: { id: WorkstreamId }) => Record<string, unknown>,
): Promise<WorkstreamFormState> {
  const values = collectValues(formData)

  return saveEntity<
    WorkstreamFormInput,
    WorkstreamFormState,
    { id: WorkstreamId },
    WorkstreamWriteError
  >({
    actionName,
    events,
    schema: workstreamFormSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => successLogFields(written),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error) => mapDomainError(error, values, notFound),
    ...formStateHandlers(values),
  })
}

export async function createWorkstreamAction(
  rawOpportunityId: string,
  _prevState: WorkstreamFormState,
  formData: FormData,
): Promise<WorkstreamFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    opportunityIdSchema,
    rawOpportunityId,
    () => mapDomainError({ code: "not_found" }, collectValues(formData), "opportunity_not_found"),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const opportunityId = parsedId.id

  return saveWorkstream(
    "createWorkstream",
    { success: "workstream:created", failure: "workstream:create_failed" },
    formData,
    "opportunity_not_found",
    (data) => {
      const { input, links } = splitLinks(data)
      return createWorkstream(opportunityId, input, zonedToday(new Date()), links)
    },
    (written) => ({ id: written.id, opportunityId }),
  )
}

export async function updateWorkstreamAction(
  id: string,
  _prevState: WorkstreamFormState,
  formData: FormData,
): Promise<WorkstreamFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamIdSchema,
    id,
    () => mapDomainError({ code: "not_found" }, collectValues(formData), "workstream_not_found"),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const workstreamId = parsedId.id

  return saveWorkstream(
    "updateWorkstream",
    { success: "workstream:updated", failure: "workstream:update_failed" },
    formData,
    "workstream_not_found",
    withFormVersion(formData, (data: WorkstreamFormInput, version) => {
      const { input, links } = splitLinks(data)
      return updateWorkstream(workstreamId, input, version, links)
    }),
    (written) => ({ id: written.id }),
  )
}

export async function setWorkstreamStatusAction(
  id: string,
  status: string,
): Promise<WorkstreamStatusState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamIdSchema,
    id,
    () => changeFailure("workstream_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const workstreamId = parsedId.id

  return changeEntity({
    actionName: "setWorkstreamStatus",
    events: { success: "workstream:status_set", failure: "workstream:status_set_failed" },
    schema: workstreamStatusChangeSchema,
    input: { status },
    persist: (data) => setWorkstreamStatus(workstreamId, data.status),
    successLogFields: (data) => ({ id: workstreamId, status: data.status }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: () => changeFailure("workstream_not_found", true),
  })
}

export async function deleteWorkstreamAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, WorkstreamId, NotFound>({
    ...deleteResult(invalidateMissionCaches),
    actionName: "deleteWorkstream",
    events: { success: "workstream:deleted", failure: "workstream:delete_failed" },
    rawId: id,
    idSchema: workstreamIdSchema,
    successLogFields: (workstreamId) => ({ id: workstreamId }),
    run: deleteWorkstream,
  })
}
