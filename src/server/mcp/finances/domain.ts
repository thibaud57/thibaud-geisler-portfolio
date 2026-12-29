import "server-only"

import { deleteTextOf } from "@/server/mcp/delete-text"
import { docsOf, type McpDomainConfig } from "@/server/mcp/domain-tools"
import { uploadTextOf } from "@/server/mcp/upload-text"

import { FINANCES_ENTITIES, FINANCES_ENTITY_BY_NAME, type FinancesEntity } from "./registry"

const SEARCH_DESCRIPTION = `Find a finance record by name, case and accents ignored. Call this first: finances_fetch, finances_update, finances_delete and finances_upload need the id it returns. Returns { results: [{ entity, id, label, hint }] }. It finds ${docsOf(FINANCES_ENTITIES, ({ search }) => search).join("; ")}.`

const FETCH_DESCRIPTION = `Fetch one finance record by id. ${docsOf(FINANCES_ENTITIES, ({ fetch }) => fetch).join(" ")} Get the id from finances_search or finances_query. Returns an error naming the id if nothing matches. Amounts are in euros, rates in percent a year, days YYYY-MM-DD.`

const QUERY_DESCRIPTION = `List the finance records of one entity, filtered and paginated. Rows are, ${docsOf(FINANCES_ENTITIES, ({ queryRow }) => queryRow).join("; ")}. Returns { rows, total }: rows and the total count before pagination. Page with offset. The sort argument is ignored: each entity has its own order, and order only picks its direction. ${docsOf(FINANCES_ENTITIES, ({ querySort }) => querySort).join(" ")} Amounts are in euros, rates in percent a year.`

const CREATE_DESCRIPTION = `Create a finance record. Call finances_search or finances_query first to check it does not exist yet. ${docsOf(FINANCES_ENTITIES, ({ create }) => create).join(" ")} Never send a login, a code or a full account or contract number. Returns the id of the new record.`

const UPDATE_DESCRIPTION = `Update a finance record by id: fields (absent stays unchanged, null clears an optional field). The patch is merged into the stored record, which is checked as a whole. When the record changes during the call, nothing is written and the error asks to fetch it again. Call finances_fetch first to read the current values. ${docsOf(FINANCES_ENTITIES, ({ update }) => update).join(" ")} Returns the id of the record.`

const fetchNotFound = (entity: string, id: string): string =>
  `No ${entity} has the id "${id}". Call finances_search or finances_query to read the ids, then call finances_fetch again.`

export const financesDomain: McpDomainConfig<FinancesEntity> = {
  prefix: "finances",
  entities: FINANCES_ENTITIES,
  byName: FINANCES_ENTITY_BY_NAME,
  texts: {
    recordNoun: "finance record",
    fetchNotFound,
    readFailure:
      "The finance records could not be read because of an internal error. Call the tool again once; if it fails again, stop and report the error.",
    queryOrderDescription: "Sort direction. Defaults to asc.",
    search: { title: "Search finance records by name", description: SEARCH_DESCRIPTION },
    fetch: { title: "Fetch a finance record", description: FETCH_DESCRIPTION },
    query: { title: "List finance records", description: QUERY_DESCRIPTION },
    create: { title: "Create a finance record", description: CREATE_DESCRIPTION },
    update: { title: "Update a finance record", description: UPDATE_DESCRIPTION },
    delete: deleteTextOf({
      prefix: "finances",
      recordNoun: "finance record",
      entities: FINANCES_ENTITIES,
    }),
    upload: uploadTextOf({ prefix: "finances", subject: "a finance record" }),
  },
}
