import "server-only"

import { deleteTextOf } from "@/server/mcp/delete-text"
import { docsOf, type McpDomainConfig } from "@/server/mcp/domain-tools"
import { uploadTextOf } from "@/server/mcp/upload-text"

import { MISSIONS_ENTITIES, MISSIONS_ENTITY_BY_NAME, type MissionsEntity } from "./registry"

const SEARCH_DESCRIPTION = `Find a mission by an approximate name of its client, its intermediary or its title, case and accents ignored. Call this first: missions_fetch and missions_query need the id it returns (the missionId of every other entity). Returns { results: [{ entity, id, label, hint }] }. Only the accepted opportunities that have a client or an intermediary are missions: ${docsOf(MISSIONS_ENTITIES, ({ search }) => search).join(" ")} The phases, contract documents, reports and workstream items are not searched by name: read them with missions_fetch on their mission or workstream, or with missions_query.`

const FETCH_DESCRIPTION = `Fetch one record of the mission follow-up by id. ${docsOf(MISSIONS_ENTITIES, ({ fetch }) => fetch).join(" ")} Call missions_search first to get a mission id. Returns an error naming the id if nothing matches. Days are YYYY-MM-DD, months YYYY-MM.`

const QUERY_DESCRIPTION = `List the records of one entity, filtered and paginated. ${docsOf(MISSIONS_ENTITIES, ({ queryRow }) => queryRow).join(" ")} Returns { rows, total }: summary rows and the total count before pagination. Page with offset. ${docsOf(MISSIONS_ENTITIES, ({ querySort }) => querySort).join(" ")}`

const CREATE_DESCRIPTION = `Create a record of the mission follow-up. ${docsOf(MISSIONS_ENTITIES, ({ create }) => create).join(" ")} A mission itself is never created here: it is an accepted opportunity, set with crm_update. Returns the id of the new record.`

const UPDATE_DESCRIPTION = `Update a record of the mission follow-up by id: fields (absent stays unchanged, null clears an optional field), without version, so the last write wins. Call missions_fetch first to read the current values. Only a workstream has Details: detailsSection replaces one of its sections and is refused for any other entity. A call writes one thing: fields that call a separate operation (reportSection, link, unlink, done, resolved) are sent alone. ${docsOf(MISSIONS_ENTITIES, ({ update }) => update).join(" ")} Returns the id of the record.`

export const missionsDomain: McpDomainConfig<MissionsEntity> = {
  prefix: "missions",
  entities: MISSIONS_ENTITIES,
  byName: MISSIONS_ENTITY_BY_NAME,
  texts: {
    recordNoun: "mission follow-up record",
    fetchNotFound: (entity, id) =>
      `No ${entity} has the id "${id}". Call missions_search to find the mission, then read its records with missions_fetch or missions_query, and call missions_fetch again.`,
    readFailure:
      "The mission follow-up could not be read because of an internal error. Call the tool again once; if it fails again, stop and report the error.",
    queryOrderDescription: "Sort direction. Defaults to asc.",
    search: { title: "Search missions by name", description: SEARCH_DESCRIPTION },
    fetch: { title: "Fetch a mission follow-up record", description: FETCH_DESCRIPTION },
    query: { title: "List mission follow-up records", description: QUERY_DESCRIPTION },
    create: { title: "Create a mission follow-up record", description: CREATE_DESCRIPTION },
    update: { title: "Update a mission follow-up record", description: UPDATE_DESCRIPTION },
    delete: deleteTextOf({
      prefix: "missions",
      recordNoun: "mission follow-up record",
      entities: MISSIONS_ENTITIES,
    }),
    upload: uploadTextOf({ prefix: "missions", subject: "the mission follow-up" }),
  },
  detailsSectionDescription:
    "Replace the body of one section of the Details of a workstream. Only a workstream has Details. Do not combine with fields.",
}
