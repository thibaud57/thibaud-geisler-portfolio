"use server"

import "server-only"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { DEV_PROJECT_GONE_TOAST } from "@/lib/admin/toasts"
import { assertNever } from "@/lib/assert-never"
import { devCardRef } from "@/lib/dev/dev-cards"
import { getCurrentUser } from "@/lib/get-current-user"
import { devCardIdSchema, type DevCardId } from "@/lib/ids"
import type { StaleError } from "@/lib/record-version"
import { devCardInputSchema, devCardStatusSchema, type DevCardInput } from "@/lib/schemas/dev-card"
import { stringField } from "@/lib/server-utils"
import {
  createDevCard,
  deleteDevCard,
  setDevCardStatus,
  updateDevCard,
  type DevCardRemovalError,
  type DevCardWriteError,
} from "@/server/dev/dev-cards"
import type { DomainResult } from "@/server/result"

import { withFormVersion } from "./_support/record-version"
import {
  changeEntity,
  changeFailure,
  deleteEntity,
  deleteResult,
  domainFailure,
  type DomainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
  type ActionEvents,
} from "./_support/shared"
import type {
  DevCardDeleteState,
  DevCardFormMessage,
  DevCardFormState,
  DevCardStatusState,
} from "./dev-cards.types"

function collectValues(formData: FormData) {
  return {
    projectId: stringField(formData, "projectId"),
    title: stringField(formData, "title"),
    type: stringField(formData, "type"),
    priority: stringField(formData, "priority"),
    status: stringField(formData, "status"),
    subproject: stringField(formData, "subproject"),
    sentryIssue: stringField(formData, "sentryIssue"),
    notes: stringField(formData, "notes"),
  }
}

const failure = domainFailure<DevCardInput, DevCardFormMessage>

function mapDomainError(
  error: Exclude<DevCardWriteError, StaleError>,
  values: DevCardFormState["values"],
): DomainFailure<DevCardFormState> {
  switch (error.code) {
    case "not_found":
      return failure(values, {}, "dev_card_not_found", true)
    // Projet supprimé ailleurs : l'écran se réaligne, la saisie reste.
    case "project_not_found":
      return failure(values, { projectId: [DEV_PROJECT_GONE_TOAST] }, error.code, true)
    case "subproject_taken":
      return failure(
        values,
        { subproject: [`Déjà sur la carte ${devCardRef(error.number)}`] },
        error.code,
      )
    // Aucun champ en cause à lui seul : le formulaire le dit en bas, d'après le code.
    case "run_not_settled":
    case "open_pull_request":
      return failure(values, {}, error.code)
    default:
      return assertNever(error)
  }
}

function saveDevCard(
  actionName: string,
  events: ActionEvents,
  values: DevCardFormState["values"],
  persist: (data: DevCardInput) => Promise<DomainResult<{ id: DevCardId }, DevCardWriteError>>,
): Promise<DevCardFormState> {
  return saveEntity<DevCardInput, DevCardFormState, { id: DevCardId }, DevCardWriteError>({
    actionName,
    events,
    schema: devCardInputSchema,
    input: values,
    persist,
    // L'identifiant seul : titre et notes sont privés.
    successLogFields: (_data, { id }) => ({ id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<DevCardInput>(values),
  })
}

export async function createDevCardAction(
  _prevState: DevCardFormState,
  formData: FormData,
): Promise<DevCardFormState> {
  await getCurrentUser()

  return saveDevCard(
    "createDevCard",
    { success: "dev_card:created", failure: "dev_card:create_failed" },
    collectValues(formData),
    (data) => createDevCard(data, "ADMIN"),
  )
}

export async function updateDevCardAction(
  id: string,
  _prevState: DevCardFormState,
  formData: FormData,
): Promise<DevCardFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const parsedId = parseIdOrNotFound(
    devCardIdSchema,
    id,
    () => mapDomainError({ code: "not_found" }, values),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const cardId = parsedId.id

  return saveDevCard(
    "updateDevCard",
    { success: "dev_card:updated", failure: "dev_card:update_failed" },
    values,
    withFormVersion(formData, (data: DevCardInput, version) =>
      updateDevCard(cardId, data, version),
    ),
  )
}

export async function setDevCardStatusAction(
  id: string,
  status: string,
): Promise<DevCardStatusState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    devCardIdSchema,
    id,
    () => changeFailure("dev_card_not_found", true),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const cardId = parsedId.id

  return changeEntity({
    actionName: "setDevCardStatus",
    events: { success: "dev_card:moved", failure: "dev_card:move_failed" },
    schema: devCardStatusSchema,
    input: { status },
    persist: (data) => setDevCardStatus(cardId, data.status),
    successLogFields: (data) => ({ id: cardId, status: data.status }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: () => changeFailure("dev_card_not_found", true),
  })
}

export async function deleteDevCardAction(id: string): Promise<DevCardDeleteState> {
  await getCurrentUser()

  return deleteEntity<DevCardDeleteState, DevCardId, DevCardRemovalError>({
    ...deleteResult(revalidateAdminPages),
    actionName: "deleteDevCard",
    events: { success: "dev_card:deleted", failure: "dev_card:delete_failed" },
    rawId: id,
    idSchema: devCardIdSchema,
    successLogFields: (cardId) => ({ id: cardId }),
    run: deleteDevCard,
    refuse: ({ code }) => ({ ok: false, message: code }),
  })
}
