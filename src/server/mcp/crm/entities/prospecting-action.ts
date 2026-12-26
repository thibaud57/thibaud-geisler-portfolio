import "server-only"
import { z } from "zod"

import type { Prisma } from "@/generated/prisma/client"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { OPTED_OUT_HIT_LABEL } from "@/lib/crm/opted-out-label"
import {
  STATUS_NOT_ALLOWED_MESSAGE,
  UNSENT_ACTION_IGNORED_MESSAGE,
} from "@/lib/crm/prospecting-action-status"
import { zonedDayStartOf, zonedIsoDay } from "@/lib/date-time"
import { personIdSchema, prospectingActionIdSchema } from "@/lib/ids"
import {
  ACTION_CHANNELS,
  ACTION_STATUSES,
  ACTION_TITLE_MAX_LENGTH,
} from "@/lib/schemas/prospecting-action"
import { revalidatePersonLists } from "@/server/crm/person-guards"
import {
  createProspectingAction,
  deleteProspectingAction,
  updateProspectingAction,
  type ProspectingActionWriteError,
} from "@/server/crm/prospecting-actions"
import { withDays, zonedDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, joinHint } from "@/server/mcp/entity-definition"
import { idOrderBy, pageQueryShape, type SortOrder } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  findProspectingActionByIdForAdmin,
  findProspectingActionDeletionFacts,
  findProspectingActionSearchRows,
  findProspectingActionsPage,
  type ProspectingActionDeletionFacts,
} from "@/server/queries/prospecting-actions"

import { prospectingActionRefusal } from "../delete-refusals"
import { dateRange } from "../date-range"
import { ZONED_DAY } from "../day-fields"
import { optionalText } from "../fields"
import { personRef } from "../person-ref"
import { conflictMessage } from "../person-write-tool"

const entityField = z
  .literal("prospecting-action")
  .describe('Type of CRM record: always "prospecting-action" here.')

// Colonnes Timestamptz : jours lus à Paris (voir `zonedDay`).
const actionDay = (description?: string) => zonedDay({ example: "2026-03-09", description })

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  title: z
    .string()
    .trim()
    .min(1)
    .max(ACTION_TITLE_MAX_LENGTH)
    .describe(`Title of the action, at most ${ACTION_TITLE_MAX_LENGTH} characters.`),
  personId: personIdSchema.describe(
    "Id of the lead the action targets: a person with a lead record who did not opt out. Get it from crm_search with the entity lead.",
  ),
  channel: z
    .enum(ACTION_CHANNELS)
    .describe(
      "Channel: CANDIDATURE, CONNEXION_LINKEDIN, DM_LINKEDIN, EMAIL, SMS_WHATSAPP, CALL or AUTRE.",
    ),
  status: z
    .enum(ACTION_STATUSES)
    .describe(
      "Status: A_FAIRE, FAIT, REPONDU, CONVERTI, REFUSE (the person declined) or IGNORE. Allowed per channel: CONNEXION_LINKEDIN takes A_FAIRE, FAIT, REPONDU (accepted) and IGNORE; CALL takes A_FAIRE, FAIT, CONVERTI and IGNORE; every other channel takes all six. A_FAIRE to IGNORE is reserved for a call that did not take place: a message never sent is deleted with crm_delete, not ignored. Changing the status sets the dates by the status rules: leaving A_FAIRE takes the real sending time (a call keeps its planned day), REPONDU, CONVERTI and REFUSE on a channel other than CALL set the reply date, any other status clears the reply and its date.",
    ),
  occurredAt: actionDay(
    "Day of the action, YYYY-MM-DD: the planned day while the status is A_FAIRE, the sending day after.",
  ),
  respondedAt: actionDay()
    .nullable()
    .describe(
      "Day the person replied, YYYY-MM-DD. Optional and used only with REPONDU, CONVERTI or REFUSE on a channel other than CALL (a call is held live and has no reply): left out or null, the status rules set it (or keep the stored one).",
    ),
  message: optionalText("Text of the message sent."),
  reply: optionalText(
    "Text of the reply received. Kept only with REPONDU, CONVERTI or REFUSE on a channel other than CALL, cleared with any other status.",
  ),
} as const

const createDataSchema = z
  .strictObject({
    title: fieldShape.title,
    personId: fieldShape.personId,
    channel: fieldShape.channel,
    occurredAt: fieldShape.occurredAt,
    status: fieldShape.status.default("A_FAIRE"),
    respondedAt: fieldShape.respondedAt.optional(),
    message: fieldShape.message.default(null),
    reply: fieldShape.reply.default(null),
  })
  .describe("Fields of the action to create. Required: title, personId, channel and occurredAt.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged, null clears message or reply.")

const actionFilterSchema = z
  .strictObject({
    status: z.enum(ACTION_STATUSES).optional().describe("Only this status."),
    channel: z.enum(ACTION_CHANNELS).optional().describe("Only this channel."),
    personId: personIdSchema.optional().describe("Only the actions of this lead."),
    occurredAt: dateRange(actionDay())
      .optional()
      .describe("Only the actions dated within this interval, days YYYY-MM-DD."),
  })
  .describe("Filters, combined with AND.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: actionFilterSchema.optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  prospectingActionIdSchema.describe(
    "Id of the prospecting action to update. Get it from crm_search first.",
  ),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  prospectingActionIdSchema.describe(
    "Id of the prospecting action to delete. Get it from crm_search first.",
  ),
)

type QueryInput = z.output<typeof querySchema>

const ACTION_DAYS = ["occurredAt", "respondedAt"] as const

const withActionDays = <T extends { occurredAt: Date; respondedAt: Date | null }>(row: T) =>
  withDays(row, ACTION_DAYS, ZONED_DAY)

// La borne haute inclut son jour entier : une action envoyée à 14 h 30 ce jour-là reste dans l'intervalle.
const dayEnd = (dayStart: Date): Date => zonedDayStartOf(dayStart, 1)

function toWhere(filters: QueryInput["filters"]): Prisma.ProspectingActionWhereInput {
  const range = filters?.occurredAt
  return {
    status: filters?.status,
    channel: filters?.channel,
    personId: filters?.personId,
    occurredAt: range && {
      gte: range.from,
      lt: range.to === undefined ? undefined : dayEnd(range.to),
    },
  }
}

// Le titre tient lieu de nom.
const nameOrder = (order: SortOrder): Prisma.ProspectingActionOrderByWithRelationInput[] => [
  { title: order },
]

// Le titre d'une action d'une personne opposée peut porter ses coordonnées : elle n'a alors pas de nom
const actionNameOf = ({ title, optedOut }: ProspectingActionDeletionFacts): string | null =>
  optedOut ? null : title

function prospectingActionWriteErrorMessage(error: ProspectingActionWriteError): string {
  switch (error.code) {
    case "person_conflict":
      return conflictMessage(error.conflict)
    case "person_not_found":
      return "No person has this personId. Call crm_search with the entity lead to find the right id, then call the tool again."
    case "not_found":
      return notFoundMessage("crm", "prospecting action")
    case "status_not_allowed":
      return `${STATUS_NOT_ALLOWED_MESSAGE}. This channel does not take this status. Read the status allowed per channel in the crm_create or crm_update description, then call the tool again.`
    case "unsent_action_ignored":
      return `${UNSENT_ACTION_IGNORED_MESSAGE}. Only a planned call can go from A_FAIRE to IGNORE. Delete a message that was never sent with crm_delete instead.`
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "crm", key: "prospecting_action", noun: "action" },
  "Call crm_query with the personId filter to check whether it was created before retrying.",
)

export const prospectingActionEntity = defineEntity({
  entity: "prospecting-action",
  docs: {
    search:
      '"lead · date · status" for a prospecting action (found by its title or by the name of its lead)',
    fetch:
      "For a prospecting action: its fields and its lead (id and name, or id only when opted out); its day fields occurredAt and respondedAt are YYYY-MM-DD days, the format crm_create and crm_update take.",
    queryRow:
      "for a prospecting action id, title, channel, status, date, reply date and lead as id and name, or id only when opted out",
    querySort:
      "A prospecting action is sorted by its title, and its day fields come as YYYY-MM-DD.",
    create:
      "For a prospecting action, personId (a lead who did not opt out and holds a lead record), title, channel and occurredAt (a day, YYYY-MM-DD) are required: the status starts at A_FAIRE, must be one the channel allows, and the dates follow the status rules. A meeting tied to an opportunity is an interview (crm_create with the entity interview), never a CALL action; a call outside any opportunity (qualification, discovery, networking) is a CALL action; a call that gives birth to an opportunity is set to CONVERTI and its follow-up is held as interviews, so nothing is counted twice.",
    update:
      "For a prospecting action, the status must be one its channel allows (the channel is checked as patched, so a patch that changes only the channel is refused when the stored status does not fit the new one), and A_FAIRE to IGNORE is refused unless the action is a call. A status change applies the status rules: leaving A_FAIRE takes the real sending time (a call keeps its planned day) unless occurredAt moves to another day in the same patch, REPONDU, CONVERTI and REFUSE keep the respondedAt sent with them (else the stored one, else today) on a channel other than CALL, any other status clears the reply and its date. The lead must not have opted out.",
    delete:
      'A prospecting action is named by its title, or "Opposée à la prospection" when its lead opted out (crm_search never returns such an action), and refused in that case: the owner erases the exchanges of a person who opted out from the admin.',
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const actions = await findProspectingActionSearchRows()
    // Le titre est un texte libre qui peut porter les coordonnées du lead opposé : une de ses actions ne se retrouve par aucun mot.
    return actions
      .map(({ person, ...action }) => ({ action, lead: personRef(person) }))
      .filter(
        ({ action, lead }) => !lead.optedOut && matchesSearch(needle, action.title, lead.name),
      )
      .map(({ action, lead }) => ({
        entity: "prospecting-action" as const,
        id: action.id,
        label: action.title,
        hint: joinHint(lead.name, zonedIsoDay(action.occurredAt), action.status),
      }))
  },
  async fetch(id) {
    const action = await findProspectingActionByIdForAdmin(id)
    if (!action) return null

    // Le lead opposé n'est connu que par son identifiant, et ses mots (titre, message, réponse) peuvent porter ses coordonnées : rien de lui ne sort d'un outil.
    const { person, title, message, reply, ...record } = action
    const lead = personRef(person)
    return {
      ...withActionDays(record),
      ...(lead.optedOut ? {} : { title, message, reply }),
      lead,
    }
  },
  async labelOf(id) {
    const facts = await findProspectingActionDeletionFacts(id)
    return facts && { label: actionNameOf(facts) }
  },
  querySchema,
  async query({ filters, sort, order, limit, offset }) {
    const { rows, total } = await findProspectingActionsPage({
      where: toWhere(filters),
      orderBy: idOrderBy(sort, order, nameOrder),
      take: limit,
      skip: offset,
    })
    return {
      rows: rows.map(({ person, title, ...row }) => {
        const lead = personRef(person)
        return { ...withActionDays(row), ...(lead.optedOut ? {} : { title }), lead }
      }),
      total,
    }
  },
  createSchema,
  create: ({ data }, ctx) =>
    writeRecord({
      run: () => createProspectingAction(data),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: prospectingActionWriteErrorMessage,
      invalidate: revalidatePersonLists,
      ...byId,
    }),
  updateSchema,
  update: (input, ctx) =>
    writeRecord({
      run: () => updateProspectingAction(input.id, input.fields ?? {}),
      ctx,
      texts: WRITES.update,
      logContext: { id: input.id },
      errorMessage: prospectingActionWriteErrorMessage,
      invalidate: revalidatePersonLists,
      ...byId,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "crm",
      entity: "prospecting-action",
      id,
      label,
      current: async () => {
        const facts = await findProspectingActionDeletionFacts(id)
        // Sans nom, l'action se désigne par le masque : un libellé erroné ne renvoie pas son titre.
        return (
          facts && {
            label: actionNameOf(facts) ?? OPTED_OUT_HIT_LABEL,
            refusal: prospectingActionRefusal(facts),
          }
        )
      },
      run: () => deleteProspectingAction(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidatePersonLists,
    }),
})
