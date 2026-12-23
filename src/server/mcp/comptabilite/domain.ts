import "server-only"

import { deleteTextOf } from "@/server/mcp/delete-text"
import { docsOf, type McpDomainConfig } from "@/server/mcp/domain-tools"
import { uploadTextOf } from "@/server/mcp/upload-text"

import { PERIOD_KEY_FORMATS } from "./declaration-tools"
import {
  COMPTABILITE_ENTITIES,
  COMPTABILITE_ENTITY_BY_NAME,
  type ComptabiliteEntity,
} from "./registry"

const SEARCH_DESCRIPTION = `Find a bookkeeping record by name, case and accents ignored. Call this first: comptabilite_fetch, comptabilite_update, comptabilite_delete and comptabilite_upload need the id it returns. Returns { results: [{ entity, id, label, hint }] }. It finds ${docsOf(COMPTABILITE_ENTITIES, ({ search }) => search).join("; ")}. The accounting rates have no name: list them with comptabilite_query.`

const FETCH_DESCRIPTION = `Fetch one bookkeeping record by id. ${docsOf(COMPTABILITE_ENTITIES, ({ fetch }) => fetch).join(" ")} Get the id from comptabilite_search or comptabilite_query. Returns an error naming the id if nothing matches. Amounts are in euros, rates in percent, days YYYY-MM-DD, months YYYY-MM.`

const QUERY_DESCRIPTION = `List the bookkeeping records of one entity, filtered and paginated. Rows are, ${docsOf(COMPTABILITE_ENTITIES, ({ queryRow }) => queryRow).join("; ")}. Returns { rows, total }: rows and the total count before pagination. Page with offset. The sort argument is ignored: each entity has its own order, and order only picks its direction. ${docsOf(COMPTABILITE_ENTITIES, ({ querySort }) => querySort).join(" ")} Amounts are in euros, rates in percent.`

const CREATE_DESCRIPTION = `Create a bookkeeping record. Call comptabilite_search or comptabilite_query first to check it does not exist yet. ${docsOf(COMPTABILITE_ENTITIES, ({ create }) => create).join(" ")} Returns the id of the new record.`

const UPDATE_DESCRIPTION = `Update a bookkeeping record by id: fields (absent stays unchanged, null clears an optional field), without version, so the last write wins. Call comptabilite_fetch first to read the current values. ${docsOf(COMPTABILITE_ENTITIES, ({ update }) => update).join(" ")} Returns the id of the record.`

const ID_FORMATS = new Map<string, string>(Object.entries(PERIOD_KEY_FORMATS))

// L'id d'une déclaration n'est pas un uuid : le refus dit sa forme.
function fetchNotFound(entity: string, id: string): string {
  const format = ID_FORMATS.get(entity)
  const expected = format === undefined ? "" : ` Its id is a period key: ${format}.`
  return `No ${entity} has the id "${id}".${expected} Call comptabilite_search or comptabilite_query to read the ids, then call comptabilite_fetch again.`
}

export const comptabiliteDomain: McpDomainConfig<ComptabiliteEntity> = {
  prefix: "comptabilite",
  entities: COMPTABILITE_ENTITIES,
  byName: COMPTABILITE_ENTITY_BY_NAME,
  texts: {
    recordNoun: "bookkeeping record",
    fetchNotFound,
    readFailure:
      "The accounting records could not be read because of an internal error. Call the tool again once; if it fails again, stop and report the error.",
    queryOrderDescription: "Sort direction. Defaults to asc.",
    search: { title: "Search bookkeeping records by name", description: SEARCH_DESCRIPTION },
    fetch: { title: "Fetch a bookkeeping record", description: FETCH_DESCRIPTION },
    query: { title: "List bookkeeping records", description: QUERY_DESCRIPTION },
    create: { title: "Create a bookkeeping record", description: CREATE_DESCRIPTION },
    update: { title: "Update a bookkeeping record", description: UPDATE_DESCRIPTION },
    delete: deleteTextOf({
      prefix: "comptabilite",
      recordNoun: "bookkeeping record",
      entities: COMPTABILITE_ENTITIES,
    }),
    upload: uploadTextOf({ prefix: "comptabilite", subject: "a bookkeeping record" }),
  },
}
