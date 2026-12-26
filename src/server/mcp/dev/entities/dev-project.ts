import "server-only"
import { z } from "zod"

import { DevProjectStatus } from "@/generated/prisma/browser"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { devProjectIdSchema, projectIdSchema } from "@/lib/ids"
import {
  DEV_PROJECT_DESCRIPTION_MAX_LENGTH,
  DEV_PROJECT_NAME_MAX_LENGTH,
  isSiteUrl,
  SITE_URL_MAX_LENGTH,
} from "@/lib/schemas/dev-project"
import { isSingleLine } from "@/lib/schemas/fields"
import {
  createDevProject,
  deleteDevProject,
  updateDevProject,
  type DevProjectWriteError,
} from "@/server/dev/dev-projects"
import type { DetailsSectionError } from "@/server/crm/details-section"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, joinHint } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaOf } from "@/server/mcp/update-input"
import {
  findDevProjectForAdmin,
  findDevProjectName,
  findDevProjectsForAdmin,
  type DevProjectRow,
} from "@/server/queries/dev-projects"
import { countDevAudits } from "@/server/queries/dev-audits"
import { countDevCards } from "@/server/queries/dev-cards"
import { countDevSpecSessions } from "@/server/queries/dev-spec-sessions"

import { details, detailsErrorMessage } from "../../crm/fields"
import { devProjectRefusal, KEPT_PROJECT_REFUSALS } from "../delete-refusals"

const entityField = z
  .literal("dev-project")
  .describe('Type of development tracking record: always "dev-project" here.')

// Le refus et la description disent la même règle à l'agent.
const SITE_URL_RULE = `https with a domain name (no IP address, localhost or internal name) without a trailing dot, no port, credentials, query or fragment, a path made of letters, digits and / - _ . ~ only, at most ${SITE_URL_MAX_LENGTH} characters`

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  name: z
    .string()
    .trim()
    .min(1)
    .max(DEV_PROJECT_NAME_MAX_LENGTH)
    .refine(isSingleLine, {
      error: "name holds on one line: remove the line breaks and control characters.",
    })
    .describe(`Name of the project, at most ${DEV_PROJECT_NAME_MAX_LENGTH} characters.`),
  description: z
    .string()
    .trim()
    .min(1)
    .max(DEV_PROJECT_DESCRIPTION_MAX_LENGTH)
    .refine(isSingleLine, {
      error: "description holds on one line: remove the line breaks and control characters.",
    })
    .describe(
      `What the project is, on one line of at most ${DEV_PROJECT_DESCRIPTION_MAX_LENGTH} characters.`,
    ),
  status: z
    .enum(DevProjectStatus)
    .describe("CONCEPTION (being designed), ACTIF, EN_PAUSE or ARCHIVE."),
  repo: z
    .string()
    .trim()
    .min(1, "Pass null to remove the repository.")
    .nullable()
    .describe(
      'GitHub repository as "owner/name" (e.g. "acme/agent-veille"). It must belong to the GitHub App of agent-os and to no other project. null removes it.',
    ),
  siteUrl: z
    .string()
    .max(SITE_URL_MAX_LENGTH)
    .refine(isSiteUrl, {
      error: `siteUrl must be a public https address such as https://veille.example.com: ${SITE_URL_RULE}. Pass null to remove it.`,
    })
    .nullable()
    .describe(
      `Public address of the live site of the project (e.g. "https://veille.example.com"): ${SITE_URL_RULE}. null removes it.`,
    ),
  publicProjectIds: z
    .array(projectIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "A public project cannot be attached twice: remove the duplicate.",
    })
    .describe(
      "Ids of the public portfolio projects that showcase this one (get them from portfolio_search, entity project, which needs a key with the portfolio domain: without it, ask the owner). Only PERSONAL projects, each attached to one development project at most. On update, sending it replaces the whole list and leaving it out keeps the current links.",
    ),
  details,
} as const

const createDataSchema = z
  .strictObject({
    name: fieldShape.name,
    description: fieldShape.description,
    status: fieldShape.status.default("CONCEPTION"),
    repo: fieldShape.repo.default(null),
    siteUrl: fieldShape.siteUrl.default(null),
    publicProjectIds: fieldShape.publicProjectIds.default([]),
    details: fieldShape.details
      .optional()
      .describe(
        "Whole journal in markdown (the Details). Omit it or send null to get the standard section template (Technique, Ressenti, Pitch).",
      ),
  })
  .describe("Fields of the project to create. Required: name and description.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe(
    "Fields to change. A field left out stays unchanged, null clears an optional field. publicProjectIds replaces the whole list.",
  )

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      status: z.enum(DevProjectStatus).optional().describe("Only this status."),
    })
    .optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaOf(
  entityField,
  devProjectIdSchema.describe("Id of the project to update. Get it from dev_search first."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  devProjectIdSchema.describe("Id of the project to delete. Get it from dev_search first."),
)

const publicProjectsView = ({ publicProjects }: DevProjectRow) =>
  publicProjects.map(({ id, title, status }) => ({ id, title, status }))

const rowView = (row: DevProjectRow) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  status: row.status,
  repo: row.repo,
  siteUrl: row.siteUrl,
  journal: row.journal,
  publicProjects: publicProjectsView(row),
})

function devProjectWriteErrorMessage(error: DevProjectWriteError | DetailsSectionError): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("dev", "development project")
    case "stale":
      return "The project changed while you were writing it. Call dev_fetch to read its current values, then call the tool again."
    case "repo_not_in_app":
      return 'This repository is not in the GitHub App of agent-os. Send its exact "owner/name", or ask the owner to add it to the App, or send null for a project without repository.'
    case "repos_unavailable":
      return "The repositories of the GitHub App cannot be listed right now, so the repository cannot be checked and nothing was written. Call the tool again without repo, or retry later."
    case "repo_taken":
      return "Another development project already follows this repository, and a repository belongs to one project only. Call dev_search with the repository name to find that project, then update it or send another repo."
    case "public_project_not_found":
      return "An id of publicProjectIds matches no portfolio project. Call portfolio_search with the entity project to find the right ids, or ask the owner if this key has no portfolio domain, then call the tool again."
    case "public_project_client":
      return "An id of publicProjectIds is a CLIENT project, and only PERSONAL projects can be attached. Remove it from publicProjectIds, then call the tool again."
    case "public_project_taken":
      return "An id of publicProjectIds is already attached to another development project. Remove it from the list, or first detach it from the project that holds it: find the one whose publicProjects has this id with dev_query, then send that project its list without it through dev_update."
    case "no_details":
    case "section_not_found":
      return detailsErrorMessage(error, "project")
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "dev", key: "dev_project", noun: "development project" },
  "Call dev_search with its name to check whether it was created before retrying.",
)

export const devProjectEntity = defineEntity({
  entity: "dev-project",
  docs: {
    search:
      '"repository · status" for a dev-project (found by name or repository). A dev-project is the private development project of the owner: its public case study is another record, found with portfolio_search. Pass entities ["dev-project"] to look for a project alone, so that cards do not crowd it out.',
    fetch:
      "For a dev-project: name, description, status, repository, site address (siteUrl), its journal (details, markdown) and its public portfolio projects (id, title, publication status).",
    queryRow:
      "for a dev-project id, name, description, status, repository, siteUrl, journal (written or to_write) and publicProjects (filter status)",
    querySort:
      "Projects are listed in the order of the admin, by status (ACTIF, CONCEPTION, EN_PAUSE, ARCHIVE) then name: sort is ignored, order desc reverses the list.",
    create:
      "A dev-project is the private development project of the owner, not the public case study of the portfolio (portfolio_search finds that one). Only name and description are required: it starts in CONCEPTION with the journal template.",
    update:
      "For a dev-project, detailsSection fills one section of its journal (Technique, Ressenti or Pitch), and publicProjectIds replaces the whole list of public projects.",
    delete:
      "A dev-project is named by its name, refused while it has cards, audits or spec sessions, and refused once its journal is written: only the owner deletes it then, from the admin. Its public portfolio projects stay.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const rows = await findDevProjectsForAdmin()
    return rows
      .filter((row) => matchesSearch(needle, row.name, row.repo))
      .map((row) => ({
        entity: "dev-project" as const,
        id: row.id,
        label: row.name,
        hint: joinHint(row.repo, row.status),
      }))
  },
  async fetch(id) {
    const project = await findDevProjectForAdmin(devProjectIdSchema.parse(id))
    if (!project) return null

    const { name, description, status, repo, siteUrl, details: journal } = project
    return {
      id: project.id,
      name,
      description,
      status,
      repo,
      siteUrl,
      details: journal,
      publicProjects: publicProjectsView(project),
    }
  },
  async labelOf(id) {
    const name = await findDevProjectName(devProjectIdSchema.parse(id))
    return name === null ? null : { label: name }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const rows = (await findDevProjectsForAdmin()).filter(
      (row) => filters?.status === undefined || row.status === filters.status,
    )
    return pageOf(rows, { order, limit, offset }, rowView)
  },
  createSchema,
  create: ({ data }, ctx) =>
    writeRecord({
      run: () => createDevProject({ ...data, details: data.details ?? null }),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: devProjectWriteErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  updateSchema,
  update: ({ id, fields = {}, detailsSection }, ctx) =>
    writeRecord({
      run: () => updateDevProject(id, fields, { section: detailsSection }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: devProjectWriteErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "dev",
      entity: "dev-project",
      id,
      label,
      current: async () => {
        const [project, cardCount, auditCount, sessionCount] = await Promise.all([
          findDevProjectForAdmin(id),
          countDevCards(id),
          countDevAudits(id),
          countDevSpecSessions(id),
        ])
        if (!project) return null
        return {
          label: project.name,
          refusal: devProjectRefusal({
            journal: project.journal,
            cardCount,
            auditCount,
            sessionCount,
          }),
        }
      },
      run: () => deleteDevProject(id),
      errorMessage: ({ code, count }) => KEPT_PROJECT_REFUSALS[code](count),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
