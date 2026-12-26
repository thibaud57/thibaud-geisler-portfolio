import "server-only"

import { deleteTextOf } from "@/server/mcp/delete-text"
import { docsOf, type McpDomainConfig } from "@/server/mcp/domain-tools"

import { DEV_ENTITIES, DEV_ENTITY_BY_NAME, type DevEntity } from "./registry"

const SEARCH_DESCRIPTION = `Find a development project or a card of its Kanban, case and accents ignored: a project by an approximate name or repository, a card by its title or number. Call this first: dev_fetch, dev_update and dev_delete need the id it returns. Returns { results: [{ entity, id, label, hint }] }, where hint is ${docsOf(DEV_ENTITIES, ({ search }) => search).join(" ")}`

const FETCH_DESCRIPTION = `Fetch one record of the development tracking by id. ${docsOf(DEV_ENTITIES, ({ fetch }) => fetch).join(" ")} Call dev_search first to get the id. Returns an error naming the id if nothing matches.`

const QUERY_DESCRIPTION = `List the records of one entity, filtered and paginated. Returns { rows, total }: summary rows (${docsOf(DEV_ENTITIES, ({ queryRow }) => queryRow).join("; ")}) and the total count before pagination. Page with offset. ${docsOf(DEV_ENTITIES, ({ querySort }) => querySort).join(" ")}`

const CREATE_DESCRIPTION = `Create a record of the development tracking. Call dev_search first to check it does not exist yet. ${docsOf(DEV_ENTITIES, ({ create }) => create).join(" ")} Returns the id of the new record.`

const UPDATE_DESCRIPTION = `Update a record of the development tracking by id: fields (absent stays unchanged, null clears an optional field), a section of the journal by title, or both, without version, so the last write wins. Call dev_fetch first to read the current values. ${docsOf(DEV_ENTITIES, ({ update }) => update).join(" ")} Returns the id of the record.`

export const devDomain: McpDomainConfig<DevEntity> = {
  prefix: "dev",
  entities: DEV_ENTITIES,
  byName: DEV_ENTITY_BY_NAME,
  texts: {
    recordNoun: "development tracking record",
    fetchNotFound: (entity, id) =>
      `No ${entity} has the id "${id}". Call dev_search to find the right id, then call dev_fetch again.`,
    readFailure:
      "The development tracking could not be read because of an internal error. Call the tool again once; if it fails again, stop and report the error.",
    queryOrderDescription: "Sort direction. Defaults to asc, the order of the admin.",
    search: { title: "Search development projects and cards", description: SEARCH_DESCRIPTION },
    fetch: { title: "Fetch a development tracking record", description: FETCH_DESCRIPTION },
    query: { title: "List development tracking records", description: QUERY_DESCRIPTION },
    create: { title: "Create a development tracking record", description: CREATE_DESCRIPTION },
    update: { title: "Update a development tracking record", description: UPDATE_DESCRIPTION },
    delete: deleteTextOf({
      prefix: "dev",
      recordNoun: "development tracking record",
      entities: DEV_ENTITIES,
    }),
  },
  detailsSectionDescription:
    "Replace the body of one section of the journal (the Details) of a dev-project. Do not combine with fields.details.",
}
