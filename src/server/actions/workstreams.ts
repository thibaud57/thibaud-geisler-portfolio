"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { zonedToday } from "@/lib/date-time"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { opportunityIdSchema, workstreamIdSchema, type WorkstreamId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import {
  workstreamInputSchema,
  workstreamStatusChangeSchema,
  type WorkstreamInput,
} from "@/lib/schemas/workstream"
import { optionalStringField, rowExists, stringField, stringValues } from "@/lib/server-utils"
import { linkWorkstreams, unlinkWorkstreams } from "@/server/missions/workstream-links"
import {
  createWorkstream,
  deleteWorkstream,
  setWorkstreamStatus,
  updateWorkstream,
  type WorkstreamWriteError,
} from "@/server/missions/workstreams"
import { ok, type DomainResult } from "@/server/result"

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
  NO_INPUT,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  WorkstreamFormMessage,
  WorkstreamFormState,
  WorkstreamLinkState,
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
  }
}

const failure = domainFailure<WorkstreamInput, WorkstreamFormMessage>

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
    data: WorkstreamInput,
  ) => Promise<DomainResult<{ id: WorkstreamId }, WorkstreamWriteError>>,
  successLogFields: (written: { id: WorkstreamId }) => Record<string, unknown>,
): Promise<WorkstreamFormState> {
  const values = collectValues(formData)

  return saveEntity<
    WorkstreamInput,
    WorkstreamFormState,
    { id: WorkstreamId },
    WorkstreamWriteError
  >({
    actionName,
    events,
    schema: workstreamInputSchema,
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
    (data) => createWorkstream(opportunityId, data, zonedToday(new Date())),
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
    withFormVersion(formData, (data: WorkstreamInput, version) =>
      updateWorkstream(workstreamId, data, version),
    ),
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

  const parsedId = workstreamIdSchema.safeParse(id)

  return deleteEntity<DeleteState, { code: "not_found" }>({
    actionName: "deleteWorkstream",
    events: { success: "workstream:deleted", failure: "workstream:delete_failed" },
    successLogFields: { id },
    exists: () => rowExists(prisma.workstream, { id }),
    destroy: () => (parsedId.success ? deleteWorkstream(parsedId.data) : Promise.resolve(ok(true))),
    ...deleteResult(invalidateMissionCaches),
  })
}

export async function linkWorkstreamsAction(
  rawA: string,
  rawB: string,
): Promise<WorkstreamLinkState> {
  await getCurrentUser()

  const notFound = () => changeFailure("workstream_not_found", true)
  const a = parseIdOrNotFound(workstreamIdSchema, rawA, notFound, invalidateMissionCaches)
  if (!a.ok) return a.state
  const b = parseIdOrNotFound(workstreamIdSchema, rawB, notFound, invalidateMissionCaches)
  if (!b.ok) return b.state

  return changeEntity({
    actionName: "linkWorkstreams",
    events: { success: "workstream_link:created", failure: "workstream_link:create_failed" },
    schema: NO_INPUT,
    input: {},
    persist: () => linkWorkstreams(a.id, b.id),
    successLogFields: () => ({ aId: a.id, bId: b.id }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error) => {
      switch (error.code) {
        case "not_found":
          return changeFailure("workstream_not_found", true)
        case "self_link":
        case "link_other_mission":
        case "already_linked":
          return changeFailure(error.code)
        default:
          return assertNever(error)
      }
    },
  })
}

export async function unlinkWorkstreamsAction(rawA: string, rawB: string): Promise<DeleteState> {
  await getCurrentUser()

  const a = workstreamIdSchema.safeParse(rawA)
  const b = workstreamIdSchema.safeParse(rawB)

  return deleteEntity<DeleteState, { code: "not_found" }>({
    actionName: "unlinkWorkstreams",
    events: { success: "workstream_link:removed", failure: "workstream_link:remove_failed" },
    successLogFields: {
      aId: a.success ? a.data : null,
      bId: b.success ? b.data : null,
    },
    // `deleteMany` ne lève jamais de P2025 : l'état est toujours « absent ».
    exists: () => Promise.resolve(false),
    destroy: () =>
      a.success && b.success ? unlinkWorkstreams(a.data, b.data) : Promise.resolve(ok(true)),
    ...deleteResult(invalidateMissionCaches),
  })
}
