import "server-only"

import { docsOf, INSTANTS, type McpDomainConfig } from "@/server/mcp/domain-tools"

import { PORTFOLIO_ENTITIES, PORTFOLIO_ENTITY_BY_NAME, type PortfolioEntity } from "./registry"

const SEARCH_DESCRIPTION = `Find portfolio records by an approximate name, case and accents ignored. Call this first: portfolio_fetch and portfolio_update need the id it returns. Returns { results: [{ entity, id, label, hint }] }, where hint tells two homonyms apart: ${docsOf(PORTFOLIO_ENTITIES, ({ search }) => search).join(", ")}.`

const FETCH_DESCRIPTION = `Fetch one portfolio record by id, with its links. ${docsOf(PORTFOLIO_ENTITIES, ({ fetch }) => fetch).join(" ")} Call portfolio_search first to get the id. Returns an error naming the id if nothing matches. ${INSTANTS}`

const QUERY_DESCRIPTION = `List portfolio records of one entity, filtered, sorted and paginated. Use it to browse (e.g. all the tags of a category, or the draft projects); use portfolio_search to find one record by name. Returns { rows, total }: summary rows (${docsOf(PORTFOLIO_ENTITIES, ({ queryRow }) => queryRow).join("; ")}) and the total count before pagination. Page with offset. ${docsOf(PORTFOLIO_ENTITIES, ({ querySort }) => querySort).join(" ")} ${INSTANTS}`

const CREATE_DESCRIPTION = `Create a portfolio record. Call portfolio_search first to check it does not exist yet. ${docsOf(PORTFOLIO_ENTITIES, ({ create }) => create).join(" ")} Returns the id, the slug and, for a project, its French title.`

const UPDATE_DESCRIPTION = `Update a portfolio record by id: fields (absent stays unchanged, null clears an optional field). Call portfolio_search first for the id, and portfolio_fetch to read the current values. ${docsOf(PORTFOLIO_ENTITIES, ({ update }) => update).join(" ")} Returns the id, the slug and, for a project, its French title.`

const DELETE_DESCRIPTION = `Delete a portfolio record for good. Call portfolio_search first, then pass its id and its exact name as label: the call is refused, and nothing is deleted, when the name differs. Only call it once the owner's proposal names this record (its name and its id). ${docsOf(PORTFOLIO_ENTITIES, ({ delete: remove }) => remove).join(" ")} Returns { deleted: { entity, id, label }, cascade }, where cascade lists what went with the record ([{ entity, ids }], empty when nothing did).`

const UPLOAD_DESCRIPTION =
  "Upload a local file to the portfolio, in two steps. This tool checks the target and returns { uploadUrl, expiresAt, maxBytes, command }: run command on the file within ten minutes, once. The upload attaches the file to its target, so no other tool call is needed. A ticket serves one upload only: if the upload is refused, call portfolio_upload again. Only call it once the owner's proposal names the target and the local file. At most 8 MiB, png, jpeg, webp or pdf."

export const portfolioDomain: McpDomainConfig<PortfolioEntity> = {
  prefix: "portfolio",
  entities: PORTFOLIO_ENTITIES,
  byName: PORTFOLIO_ENTITY_BY_NAME,
  texts: {
    recordNoun: "portfolio record",
    fetchNotFound: (entity, id) =>
      `No ${entity} has the id "${id}". Call portfolio_search to find the right id, then call portfolio_fetch again.`,
    readFailure:
      "The portfolio could not be read because of an internal error. Call the tool again once; if it fails again, stop and report the error.",
    queryOrderDescription:
      "Sort direction. Defaults to asc: for the name sort, asc follows the order of the admin.",
    search: { title: "Search portfolio records by name", description: SEARCH_DESCRIPTION },
    fetch: { title: "Fetch a portfolio record", description: FETCH_DESCRIPTION },
    query: { title: "List portfolio records with filters", description: QUERY_DESCRIPTION },
    create: { title: "Create a portfolio record", description: CREATE_DESCRIPTION },
    update: { title: "Update a portfolio record", description: UPDATE_DESCRIPTION },
    delete: { title: "Delete a portfolio record", description: DELETE_DESCRIPTION },
    upload: { title: "Upload a file to the portfolio", description: UPLOAD_DESCRIPTION },
  },
}
