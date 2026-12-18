import "server-only"
import type { McpServer, ServerContext } from "@modelcontextprotocol/server"
import { z } from "zod"

import { companyIdSchema } from "@/lib/ids"
import { refreshCompanyLogo } from "@/server/crm/companies"
import { deleteTextOf } from "@/server/mcp/delete-text"
import { docsOf, INSTANTS, type McpDomainConfig } from "@/server/mcp/domain-tools"
import type { McpLogger } from "@/server/mcp/logger"
import { guardTool, toolError, toolJson } from "@/server/mcp/results"
import { uploadTextOf } from "@/server/mcp/upload-text"

import { companyLogoErrorMessage, refreshCompanyLogoCaches } from "./entities/company"
import { CRM_ENTITIES, CRM_ENTITY_BY_NAME, type CrmEntity } from "./registry"

const SEARCH_DESCRIPTION = `Find CRM records by an approximate name, case and accents ignored. Call this first: crm_fetch and crm_update need the id it returns. Returns { results: [{ entity, id, label, hint }] }, where hint tells two homonyms apart: ${docsOf(CRM_ENTITIES, ({ search }) => search).join(", ")}. A person who opted out of prospecting is returned only on their exact email or LinkedIn URL, as { label: "Opposée à la prospection", optedOut: true } without name: never recreate or contact them.`

const FETCH_DESCRIPTION = `Fetch one CRM record by id, with its links. ${docsOf(CRM_ENTITIES, ({ fetch }) => fetch).join(" ")} A person who opted out is reduced to { id, name: null, optedOut: true, optedOutAt }. Call crm_search first to get the id. Returns an error naming the id if nothing matches. ${INSTANTS}`

const QUERY_DESCRIPTION = `List CRM records of one entity, filtered, sorted and paginated. Use it to browse (e.g. all active companies); use crm_search to find one record by name. Returns { rows, total }: summary rows (id, name, slug or company, status, types, zones, updated date; ${docsOf(CRM_ENTITIES, ({ queryRow }) => queryRow).join("; ")}) and the total count before pagination. Persons who opted out are never listed. Page with offset. ${docsOf(CRM_ENTITIES, ({ querySort }) => querySort).join(" ")} ${INSTANTS}`

const CREATE_DESCRIPTION = `Create a CRM record. Call crm_search first to check it does not exist yet. ${docsOf(CRM_ENTITIES, ({ create }) => create).join(" ")} A duplicate email or LinkedIn URL, or a person who opted out, is refused. The legal entity of the owner's own company (type MA_SOCIETE) is only edited in the admin. The score of a lead is computed by the app from its qualification points and cannot be written. Returns the id (and the slug and name for a company, the title for an opportunity) of the new record.`

const UPDATE_DESCRIPTION = `Update a CRM record by id: fields (absent stays unchanged, null clears an optional field), a Details section by title, or both. Call crm_search first for the id, and crm_fetch to read the current values. Replacing one Details section leaves the others untouched. Only a company, a lead, a contact, an opportunity, an interview and an engagement journal have Details: a signal, a prospecting action, a weekly review, a sourcing candidate and an engagement note take fields only and refuse detailsSection. The legal entity of the owner's own company (type MA_SOCIETE) is only edited in the admin, and the record of a person who opted out is locked. The score of a lead is computed by the app from its qualification points and cannot be written. ${docsOf(CRM_ENTITIES, ({ update }) => update).join(" ")} Returns the id (and the slug and name for a company, the title for an opportunity).`

// La relance du registre (Traitement 7) avant la purge d'un lead échu n'est pas contrôlée par l'app : la Proposition acceptée du propriétaire en répond.
const DELETE_RULE =
  "A lead whose retention is over (crm_query with the entity lead and the filter retentionOver lists them) can be deleted. The processing register asks for a follow-up before the purge, and the app does not check it: in your proposal, say whether crm_query with the entity prospecting-action and the filter personId shows an action sent after the end of the retention, still without a response. A lead whose last exchange is a refusal (status REFUSE) is not followed up: say so in your proposal instead of checking for a follow-up. The owner decides on that basis. "

const fetchCompanyLogoInputSchema = z.strictObject({
  id: companyIdSchema.describe("Id of the company. Get it from crm_search first."),
})

function registerFetchCompanyLogo(
  server: McpServer,
  logger: (ctx: ServerContext) => McpLogger,
): void {
  server.registerTool(
    "crm_fetch_company_logo",
    {
      title: "Fetch the logo of a company",
      description:
        "Fetch the logo of a company from its website and store it in logoFilename. Call crm_search first for the id. The company needs a websiteUrl: fill it with crm_update if missing (a Wayback Machine capture works when the site cannot be read). Replaces the current logo. Returns { id, logoFilename }.",
      inputSchema: fetchCompanyLogoInputSchema,
      annotations: { idempotentHint: true },
    },
    ({ id }, ctx) => {
      const log = logger(ctx)
      return guardTool(
        log,
        {
          event: "company_logo:fetch_failed",
          message:
            "The logo could not be fetched because of an internal error. Call crm_fetch to check the company's current logoFilename before retrying.",
          context: { id },
        },
        () => refreshCompanyLogo(id),
        (result) => {
          if (!result.ok) return toolError(companyLogoErrorMessage(result.error))

          refreshCompanyLogoCaches()
          log.info({ event: "company_logo:fetched", id })
          return toolJson({ id, logoFilename: result.value.key })
        },
      )
    },
  )
}

export const crmDomain: McpDomainConfig<CrmEntity> = {
  prefix: "crm",
  entities: CRM_ENTITIES,
  byName: CRM_ENTITY_BY_NAME,
  texts: {
    recordNoun: "CRM record",
    fetchNotFound: (entity, id) =>
      `No ${entity} has the id "${id}". Call crm_search to find the right id, then call crm_fetch again.${entity === "engagement-journal" ? " An accepted opportunity without a journal is not found either: create the journal with crm_create." : ""}`,
    readFailure:
      "The CRM could not be read because of an internal error. Call the tool again once; if it fails again, stop and report the error.",
    queryOrderDescription:
      "Sort direction. Defaults to asc, desc for a weekly review and a sourcing candidate.",
    search: { title: "Search CRM records by name", description: SEARCH_DESCRIPTION },
    fetch: { title: "Fetch a CRM record", description: FETCH_DESCRIPTION },
    query: { title: "List CRM records with filters", description: QUERY_DESCRIPTION },
    create: { title: "Create a CRM record", description: CREATE_DESCRIPTION },
    update: { title: "Update a CRM record", description: UPDATE_DESCRIPTION },
    delete: deleteTextOf({
      prefix: "crm",
      recordNoun: "CRM record",
      entities: CRM_ENTITIES,
      domainRule: DELETE_RULE,
    }),
    upload: uploadTextOf({
      prefix: "crm",
      subject: "the CRM",
    }),
  },
  detailsSectionDescription:
    "Replace the body of one section of the Details. Only a company, a lead, a contact, an opportunity, an interview and an engagement journal have Details. Do not combine with fields.details.",
  registerExtraTools: registerFetchCompanyLogo,
}
