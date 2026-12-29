import "server-only"
import { z } from "zod"

import { ContractDocumentKind } from "@/generated/prisma/browser"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { assertNever } from "@/lib/assert-never"
import { companyIdSchema, contractDocumentIdSchema, opportunityIdSchema } from "@/lib/ids"
import { contractDocumentLabel } from "@/lib/missions/mission-view"
import { optionalText } from "@/server/mcp/crm/fields"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  createContractDocument,
  updateContractDocument,
  type ContractDocumentWriteError,
} from "@/server/missions/contract-documents"
import { findContractDocumentForAdmin, findMissionForAdmin } from "@/server/queries/missions"

import { contractDocumentView } from "../views"

const entityField = z
  .literal("contract-document")
  .describe('Type of mission follow-up record: always "contract-document" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  kind: z
    .enum(ContractDocumentKind)
    .describe(`Type of document: ${Object.values(ContractDocumentKind).join(", ")}.`),
  reference: optionalText('Reference printed on the document (e.g. "BC-0001").'),
  signedAt: dateColumnDay({
    example: "2027-01-04",
    description: "Day the document was signed, YYYY-MM-DD. null while it is not signed.",
  }).nullable(),
} as const

const createDataSchema = z
  .strictObject({
    companyId: companyIdSchema.describe(
      "Id of the company that signs the document with the owner (the client or its intermediary): the contractor of the phase it covers. Get it from crm_search with the entity company.",
    ),
    kind: fieldShape.kind,
    reference: fieldShape.reference.default(null),
    // `prefault` : Zod retire le `default` d'un codec du schéma que lit l'agent.
    signedAt: fieldShape.signedAt.prefault(null),
  })
  .describe("Fields of the document to create. reference and signedAt are optional.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe(
    "Fields to change. A field left out stays unchanged, null clears reference and signedAt. The company of a document cannot change.",
  )

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      missionId: opportunityIdSchema.describe("The mission whose documents to list. Required."),
    })
    .describe("Filters. missionId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  contractDocumentIdSchema.describe("Id of the document to update. Get it from missions_query."),
  updateFieldsSchema,
)

function documentErrorMessage({ code }: ContractDocumentWriteError): string {
  switch (code) {
    case "company_not_found":
      return "No company has this companyId. Call crm_search with the entity company to find the right id, then call the tool again."
    case "not_found":
      return notFoundMessage("missions", "contract document")
    case "stale":
      return "The document changed in the meantime. Call missions_fetch to read it, then call the tool again."
    case "file_empty":
    case "file_too_large":
    case "file_type_not_allowed":
    case "file_type_mismatch":
      return "The file of a document is only deposited with missions_upload."
    default:
      return assertNever(code)
  }
}

const WRITES = writeTexts(
  { prefix: "missions", key: "contract_document", noun: "contract document" },
  "Call missions_query with the entity contract-document to check whether it was created before retrying: it lists the documents of the client, the intermediary and the contractors of the mission. For any other company, ask the owner to check in the admin.",
)

export const contractDocumentEntity = defineEntity({
  entity: "contract-document",
  docs: {
    fetch:
      "For a contract document (contract, amendment, purchase order, etc.): company, kind, reference, signing day and file name.",
    queryRow:
      "for a contract document (filter missionId, required) id, company, kind, reference, signing day and file name, for every document of the companies of the mission, attached to a phase or not",
    querySort: "The contract documents of a mission are listed by company, then in creation order.",
    create:
      "For a contract document: companyId and kind are required. Create it first, then attach it to its phase with documentId (missions_create or missions_update, entity phase) and deposit its file with missions_upload.",
    update: "For a contract document: kind, reference and signedAt.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const document = await findContractDocumentForAdmin(contractDocumentIdSchema.parse(id))
    return document && contractDocumentView(document)
  },
  async labelOf(id) {
    const document = await findContractDocumentForAdmin(contractDocumentIdSchema.parse(id))
    return document && { label: contractDocumentLabel(document) }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const mission = await findMissionForAdmin(filters.missionId, new Date())
    return pageOf(mission?.documents ?? [], { order, limit, offset }, contractDocumentView)
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { companyId, ...input } = data
    return writeRecord({
      run: () => createContractDocument(companyId, input, null),
      ctx,
      texts: WRITES.create,
      logContext: { companyId },
      errorMessage: documentErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writeRecord({
      run: () => updateContractDocument(id, fields, null),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: documentErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    }),
})
