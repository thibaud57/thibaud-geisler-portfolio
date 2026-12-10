"use server"

import "server-only"
import { revalidatePath } from "next/cache"

import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { companyIdSchema, contractDocumentIdSchema, type ContractDocumentId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import {
  contractDocumentInputSchema,
  type ContractDocumentInput,
} from "@/lib/schemas/contract-document"
import { rowExists, stringField } from "@/lib/server-utils"
import {
  createContractDocument,
  deleteContractDocument,
  updateContractDocument,
  type ContractDocumentError,
} from "@/server/missions/contract-documents"
import { ok, type DomainResult } from "@/server/result"

import { chosenFile, missionFileErrorText } from "./_support/mission-file"
import { withFormVersion } from "./_support/record-version"
import {
  type ActionEvents,
  deleteEntity,
  domainFailure,
  type DomainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  ContractDocumentField,
  ContractDocumentFormMessage,
  ContractDocumentFormState,
} from "./contract-documents.types"

function invalidateContractDocumentCaches(): void {
  revalidatePath(ADMIN_MISSIONS_PATH)
}

function collectValues(formData: FormData): ContractDocumentFormState["values"] {
  return {
    kind: stringField(formData, "kind"),
    reference: stringField(formData, "reference"),
    signedAt: stringField(formData, "signedAt"),
  }
}

const failure = domainFailure<
  ContractDocumentInput,
  ContractDocumentFormMessage,
  ContractDocumentField
>

function mapDomainError(
  error: ContractDocumentError,
  values: ContractDocumentFormState["values"],
): DomainFailure<ContractDocumentFormState> {
  switch (error.code) {
    case "company_not_found":
      return failure(values, {}, "company_not_found", true)
    case "not_found":
      return failure(values, {}, "contract_document_not_found", true)
    case "document_in_use":
      return failure(values, {}, "document_in_use")
    case "stale":
      return failure(values, {}, "record_stale")
    case "file_empty":
    case "file_too_large":
    case "file_type_not_allowed":
    case "file_type_mismatch":
      return failure(values, { file: [missionFileErrorText(error)] }, null)
    default:
      return assertNever(error)
  }
}

interface WrittenContractDocument {
  id: ContractDocumentId
}

function saveContractDocument(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  file: File | null,
  persist: (
    data: ContractDocumentInput,
  ) => Promise<DomainResult<WrittenContractDocument, ContractDocumentError | StaleError>>,
): Promise<ContractDocumentFormState> {
  const values = collectValues(formData)

  return saveEntity<
    ContractDocumentInput,
    ContractDocumentFormState,
    WrittenContractDocument,
    ContractDocumentError | StaleError
  >({
    actionName,
    events,
    schema: contractDocumentInputSchema,
    input: values,
    persist,
    successLogFields: (_data, document) => ({ id: document.id, size: file?.size ?? null }),
    invalidateCaches: invalidateContractDocumentCaches,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers(values),
  })
}

export async function createContractDocumentAction(
  rawCompanyId: string,
  _prevState: ContractDocumentFormState,
  formData: FormData,
): Promise<ContractDocumentFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    companyIdSchema,
    rawCompanyId,
    () => mapDomainError({ code: "company_not_found" }, collectValues(formData)),
    invalidateContractDocumentCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const companyId = parsedId.id
  const file = chosenFile(formData)

  return saveContractDocument(
    "createContractDocument",
    { success: "contract_document:created", failure: "contract_document:create_failed" },
    formData,
    file,
    (data) => createContractDocument(companyId, data, file),
  )
}

export async function updateContractDocumentAction(
  id: string,
  _prevState: ContractDocumentFormState,
  formData: FormData,
): Promise<ContractDocumentFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    contractDocumentIdSchema,
    id,
    () => mapDomainError({ code: "not_found" }, collectValues(formData)),
    invalidateContractDocumentCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const documentId = parsedId.id
  const file = chosenFile(formData)

  return saveContractDocument(
    "updateContractDocument",
    { success: "contract_document:updated", failure: "contract_document:update_failed" },
    formData,
    file,
    withFormVersion(formData, (data: ContractDocumentInput, version) =>
      updateContractDocument(documentId, data, file, version),
    ),
  )
}

export async function deleteContractDocumentAction(
  id: string,
): Promise<DeleteState<"document_in_use">> {
  await getCurrentUser()

  const parsedId = contractDocumentIdSchema.safeParse(id)

  return deleteEntity<DeleteState<"document_in_use">, { code: "not_found" | "document_in_use" }>({
    actionName: "deleteContractDocument",
    events: { success: "contract_document:deleted", failure: "contract_document:delete_failed" },
    successLogFields: { id },
    exists: () => rowExists(prisma.contractDocument, { id }),
    destroy: () =>
      parsedId.success ? deleteContractDocument(parsedId.data) : Promise.resolve(ok(true)),
    onRefusal: () => ({ ok: false, message: "document_in_use" }),
    invalidateCaches: invalidateContractDocumentCaches,
    onSuccess: () => ({ ok: true, message: null }),
    onUnknownError: () => ({ ok: false, message: "unknown_error" }),
  })
}
