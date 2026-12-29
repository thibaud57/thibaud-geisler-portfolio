import "server-only"
import { z } from "zod"

import { loanDocumentIdSchema, loanIdSchema } from "@/lib/ids"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { toolError } from "@/server/mcp/results"
import { findLoanDocumentRecord } from "@/server/queries/finance-records"
import { findAdminLoan } from "@/server/queries/finances"

import { childrenOf, loanDocumentLabel, loanDocumentView } from "../views"

const entityField = z
  .literal("loan-document")
  .describe('Type of finance record: always "loan-document" here.')

const UPLOAD_REFUSAL =
  "A loan document is added with finances_upload: entity loan, slot document, name."

// Tout champ reçu mène au même renvoi : un schéma strict répondrait par le champ inconnu.
const noFields = z
  .looseObject({})
  .describe("No field: a loan document is added with finances_upload.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({ loanId: loanIdSchema.describe("The loan whose documents to list. Required.") })
    .describe("Filters. loanId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: noFields })

const updateSchema = z.strictObject({
  entity: entityField,
  id: loanDocumentIdSchema,
  fields: noFields.optional(),
})

const refuseWrite = () => Promise.resolve(toolError(UPLOAD_REFUSAL))

export const loanDocumentEntity = defineEntity({
  entity: "loan-document",
  docs: {
    fetch: "For a loan document: label, loanId, name (its file name) and size in bytes.",
    queryRow: "for a loan document (filter loanId, required) the same fields as finances_fetch",
    querySort: "The documents of a loan are listed in the order they were added.",
    create:
      "A loan document is not created by this tool: add its file with finances_upload (entity loan, slot document, name).",
    update: "A loan document cannot be changed: add a new file with finances_upload.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const document = await findLoanDocumentRecord(loanDocumentIdSchema.parse(id))
    return document && loanDocumentView(document)
  },
  async labelOf(id) {
    const document = await findLoanDocumentRecord(loanDocumentIdSchema.parse(id))
    return document && { label: loanDocumentLabel(document) }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const loan = await findAdminLoan(filters.loanId)
    const documents = loan ? childrenOf(loan, loan.documents) : []
    return pageOf(documents, { order, limit, offset }, loanDocumentView)
  },
  createSchema,
  create: refuseWrite,
  updateSchema,
  update: refuseWrite,
})
