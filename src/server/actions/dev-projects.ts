"use server"

import "server-only"

import type { z } from "zod"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { assertNever } from "@/lib/assert-never"
import { getCurrentUser } from "@/lib/get-current-user"
import { devProjectIdSchema, type DevProjectId } from "@/lib/ids"
import type { StaleError } from "@/lib/record-version"
import {
  devProjectInputSchema,
  devProjectPatchSchema,
  type DevProjectInput,
} from "@/lib/schemas/dev-project"
import { optionalStringField, stringField, stringValues } from "@/lib/server-utils"
import type { DetailsSectionError } from "@/server/crm/details-section"
import {
  createDevProject,
  deleteDevProject,
  updateDevProject,
  type DevProjectDeleteError,
  type DevProjectWriteError,
} from "@/server/dev/dev-projects"
import type { DomainResult } from "@/server/result"

import { withFormVersion } from "./_support/record-version"
import {
  deleteEntity,
  deleteResult,
  domainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
  type ActionEvents,
} from "./_support/shared"
import type {
  DevProjectDeleteState,
  DevProjectFormMessage,
  DevProjectFormState,
} from "./dev-projects.types"

type DevProjectError = DevProjectWriteError | DetailsSectionError | StaleError

function collectValues(formData: FormData) {
  return {
    name: stringField(formData, "name"),
    description: stringField(formData, "description"),
    status: stringField(formData, "status"),
    repo: optionalStringField(formData, "repo"),
    siteUrl: stringField(formData, "siteUrl"),
    // Le combobox n'émet aucun champ pour une sélection vide : elle retire tous les liens.
    publicProjectIds: stringValues(formData, "publicProjectIds"),
    details: stringField(formData, "details"),
  }
}

const failure = domainFailure<DevProjectInput, DevProjectFormMessage>

function mapDomainError(
  error: Exclude<DevProjectError, StaleError>,
  values: DevProjectFormState["values"],
) {
  const onRepo = (text: string, code: DevProjectFormMessage) =>
    failure(values, { repo: [text] }, code)
  const onPublicProjects = (text: string, code: DevProjectFormMessage) =>
    failure(values, { publicProjectIds: [text] }, code)

  switch (error.code) {
    case "not_found":
      return failure(values, {}, "dev_project_not_found", true)
    case "repos_unavailable":
      return onRepo("Liste des dépôts indisponible pour le moment.", error.code)
    case "repo_not_in_app":
      return onRepo("Ce dépôt ne fait pas partie de la GitHub App", error.code)
    case "repo_taken":
      return onRepo("Ce dépôt a déjà un projet", error.code)
    case "public_project_not_found":
      return onPublicProjects("Un des projets publics n'existe plus, rechargez la page", error.code)
    case "public_project_client":
      return onPublicProjects("Un projet client ne se rattache pas : retirez-le", error.code)
    case "public_project_taken":
      return onPublicProjects("Ce projet public est déjà rattaché à un autre projet", error.code)
    // Le formulaire envoie le bilan entier, jamais une section : ces refus ne viennent que des agents.
    case "no_details":
    case "section_not_found":
      return failure(values, {}, "unknown_error")
    default:
      return assertNever(error)
  }
}

function saveDevProject<TInput extends object>(
  actionName: string,
  events: ActionEvents,
  values: DevProjectFormState["values"],
  schema: z.ZodType<TInput>,
  input: unknown,
  persist: (data: TInput) => Promise<DomainResult<{ id: DevProjectId }, DevProjectError>>,
): Promise<DevProjectFormState> {
  return saveEntity<TInput, DevProjectFormState, { id: DevProjectId }, DevProjectError>({
    actionName,
    events,
    schema,
    input,
    persist,
    // L'identifiant seul : le journal est privé.
    successLogFields: (_data, { id }) => ({ id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<DevProjectInput>(values),
  })
}

export async function createDevProjectAction(
  _prevState: DevProjectFormState,
  formData: FormData,
): Promise<DevProjectFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  return saveDevProject(
    "createDevProject",
    { success: "dev_project:created", failure: "dev_project:create_failed" },
    values,
    devProjectInputSchema,
    { ...values, repo: values.repo ?? "" },
    createDevProject,
  )
}

export async function updateDevProjectAction(
  rawId: string,
  _prevState: DevProjectFormState,
  formData: FormData,
): Promise<DevProjectFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const parsedId = parseIdOrNotFound(
    devProjectIdSchema,
    rawId,
    () => failure(values, {}, "dev_project_not_found", true),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const id = parsedId.id

  return saveDevProject(
    "updateDevProject",
    { success: "dev_project:updated", failure: "dev_project:update_failed" },
    values,
    devProjectPatchSchema,
    values,
    withFormVersion(formData, (data: z.output<typeof devProjectPatchSchema>, version) =>
      updateDevProject(id, data, { expectedVersion: version }),
    ),
  )
}

export async function deleteDevProjectAction(rawId: string): Promise<DevProjectDeleteState> {
  await getCurrentUser()

  return deleteEntity<DevProjectDeleteState, DevProjectId, DevProjectDeleteError>({
    ...deleteResult(revalidateAdminPages),
    refuse: ({ code }) => ({ ok: false, message: code }),
    actionName: "deleteDevProject",
    events: { success: "dev_project:deleted", failure: "dev_project:delete_failed" },
    rawId,
    idSchema: devProjectIdSchema,
    successLogFields: (id) => ({ id }),
    run: deleteDevProject,
  })
}
