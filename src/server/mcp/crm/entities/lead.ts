import "server-only"
import { z } from "zod"

import { LeadChannel, LeadInterest, LeadOrigin, LeadStatus } from "@/generated/prisma/browser"
import type { Prisma } from "@/generated/prisma/client"
import { leadDetailsTemplate } from "@/lib/crm/details-templates"
import {
  LEAD_QUALIFICATION_GRID,
  QUALIFICATION_MAX,
  type QualificationField,
} from "@/lib/crm/lead-qualification"
import { leadDisplayStatus } from "@/lib/crm/lead-display-status"
import { personIdSchema, type PersonId } from "@/lib/ids"
import { zonedIsoDay } from "@/lib/date-time"
import {
  createLead,
  deleteLead,
  updateLead,
  type LeadDeleteError,
  type LeadPatch,
} from "@/server/crm/leads"
import { revalidatePersonLists } from "@/server/crm/person-guards"
import { withDays } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import { deleteRecord } from "@/server/mcp/results"
import { updateSchemaOf } from "@/server/mcp/update-input"
import type { Refusable } from "@/server/result"
import {
  findLeadByIdForAdmin,
  findLeadDeletionFacts,
  findLeadPerson,
  findLeadsPage,
  findRetentionOverLeadIds,
} from "@/server/queries/leads"

import { leadRefusal } from "../delete-refusals"
import { withMonth, withSignalFacts, ZONED_DAY } from "../day-fields"
import {
  newPersonShape,
  PERSON_DOCS,
  personFieldShape,
  personFilterShape,
  personFilterWhere,
  personOrderBy,
} from "../person-fields"
import { personRef, rolesOf } from "../person-ref"
import { searchPersons } from "../person-search"
import { personCascade, personWrites, writePerson } from "../person-write-tool"

const entityField = z.literal("lead").describe('Type of CRM record: always "lead" here.')

const pillarTiers = (origin: LeadOrigin, field: QualificationField) => {
  const { label, tiers } = LEAD_QUALIFICATION_GRID[origin][field]
  const listed = tiers
    .map((tier, points) => `${points} = ${tier}`)
    .reverse()
    .join(", ")
  return `${origin} ${label}: ${listed}`
}

const pointShape = (field: QualificationField) =>
  z
    .number()
    .int()
    .min(0)
    .max(QUALIFICATION_MAX[field])
    .nullable()
    .describe(
      `Qualification points, 0 to ${QUALIFICATION_MAX[field]}. null clears it. ${pillarTiers("INBOUND", field)}. ${pillarTiers("OUTBOUND", field)}.`,
    )

// `score`, `optedOutAt` et `exchangesErasedAt` restent hors des schémas : un champ exclu est refusé, jamais ignoré. Le score se calcule depuis les quatre points.
const roleShape = {
  origin: z
    .enum(LeadOrigin)
    .describe("How the lead came: INBOUND (the lead wrote first) or OUTBOUND."),
  status: z
    .enum(LeadStatus)
    .describe("Pipeline status (NOUVEAU, SUSPECT, DISCUSSION, HORS_ICP, PERDU, STAND_BY)."),
  interest: z.enum(LeadInterest).nullable().describe("Level of interest. null clears it."),
  channel: z.enum(LeadChannel).nullable().describe("Channel of the first contact. null clears it."),
  budgetPoints: pointShape("budgetPoints"),
  needPoints: pointShape("needPoints"),
  authorityPoints: pointShape("authorityPoints"),
  fitPoints: pointShape("fitPoints"),
} as const

const fieldShape = { ...personFieldShape, ...roleShape } as const

const createDataSchema = z
  .strictObject({
    ...newPersonShape,
    origin: roleShape.origin,
    status: roleShape.status.default("NOUVEAU"),
    interest: roleShape.interest.default(null),
    channel: roleShape.channel.default(null),
    budgetPoints: roleShape.budgetPoints.default(null),
    needPoints: roleShape.needPoints.default(null),
    authorityPoints: roleShape.authorityPoints.default(null),
    fitPoints: roleShape.fitPoints.default(null),
    details: personFieldShape.details
      .optional()
      .describe(
        "Whole Details text in markdown. Omit it to get the standard lead template for the origin. null creates the lead without Details.",
      ),
  })
  .describe("Fields of the lead to create. Only name and origin are required.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe(
    "Fields to change. A field left out stays unchanged, null clears an optional field. Changing origin clears the qualification points the same call does not send (their tiers mean something else under the other origin), so send the new points in the same call.",
  )

const leadFilterSchema = z
  .strictObject({
    status: z.enum(LeadStatus).optional().describe("Only this pipeline status."),
    origin: z.enum(LeadOrigin).optional().describe("Only this origin."),
    interest: z.enum(LeadInterest).optional().describe("Only this level of interest."),
    channel: z.enum(LeadChannel).optional().describe("Only this channel."),
    retentionOver: z
      .literal(true)
      .optional()
      .describe(
        "true: only the leads whose retention period is over (three years since the last contact, or since the creation when none), the ones the register requires to purge. Checked at the time of the call. Leave it out to list every lead.",
      ),
    ...personFilterShape("leads"),
  })
  .describe("Filters, combined with AND.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: leadFilterSchema.optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaOf(
  entityField,
  personIdSchema.describe("Id of the lead to update. Get it from crm_search first."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  personIdSchema.describe("Id of the lead to delete. Get it from crm_search first."),
)

// La conservation n'a pas d'équivalent SQL : les identifiants des leads échus arrivent calculés, `total` et la pagination s'appliquent après.
function toWhere(
  filters: z.output<typeof querySchema>["filters"],
  retentionOverIds: readonly PersonId[] | undefined,
): Prisma.LeadWhereInput {
  return {
    status: filters?.status,
    origin: filters?.origin,
    interest: filters?.interest,
    channel: filters?.channel,
    person: {
      ...personFilterWhere(filters),
      id: retentionOverIds && { in: [...retentionOverIds] },
    },
  }
}

// Un seul code restant : `until` n'existe que sur lui, un code ajouté au domaine casse cette destructuration au typage.
const leadDeleteErrorMessage = ({ until }: Refusable<LeadDeleteError>): string =>
  `This person opted out of prospecting: the record stays until ${zonedIsoDay(until)}, the end of the three years of the opt-out list.`

const WRITES = personWrites("lead")

export const leadEntity = defineEntity({
  entity: "lead",
  docs: {
    ...PERSON_DOCS,
    create:
      "For a lead, only name and origin are required; the score is computed by the app from budgetPoints, needPoints, authorityPoints and fitPoints.",
    queryRow: "for a lead its score",
    delete:
      'A lead is named by its name, or "Opposée à la prospection" for a person who opted out (they have no name). Until the end of its retention (three years after the last contact, or after the opt-out) a lead is refused when it is PERDU or HORS_ICP, has prospecting actions or interviews, brought an opportunity or opted out: the answer gives the end day and the tool that detaches each cause. Once the retention is over none of these refusals applies: the lead goes with its signals, and its person with its prospecting actions unless it is also a contact. The interviews stay: the person is only removed from the interviews it attended.',
  },
  search: (query) => searchPersons("lead", query),
  async fetch(id) {
    const personId = personIdSchema.parse(id)
    const head = await findLeadPerson(personId)
    if (!head) return null
    // Une fiche opposée n'a que son identifiant et la date : email et LinkedIn restent en base pour la garde de doublon, pas pour l'agent. Lue avant le graphe complet.
    if (head.optedOutAt) return { ...personRef(head), optedOutAt: head.optedOutAt }

    const now = new Date()
    const lead = await findLeadByIdForAdmin(personId, now)
    if (!lead) return null

    // Posé avant que `plannedCalls` ne sorte de la fiche : le statut affiché en dépend.
    const displayStatus = leadDisplayStatus(lead, now)
    const { hasContactRole, interviews, plannedCalls, ...record } = lead
    return {
      ...withDays(withDays(record, ["metAt"]), ["lastContactAt"], ZONED_DAY),
      displayStatus,
      opportunities: record.opportunities.map(withMonth),
      signals: record.signals.map(withSignalFacts(now)),
      roles: rolesOf({ lead: true, contact: hasContactRole }),
      // Les entretiens de l'opportunité n'entrent pas dans le contexte de l'agent : l'opportunité se lit par son id. `plannedCalls` sert au seul statut affiché, `actionsCount` suffit à l'agent
      interviews: interviews.map(({ opportunity, ...interview }) => ({
        ...interview,
        opportunity: { id: opportunity.id, title: opportunity.title },
      })),
    }
  },
  async labelOf(id) {
    const head = await findLeadPerson(personIdSchema.parse(id))
    return head && { label: personRef(head).name }
  },
  querySchema,
  async query({ filters, sort, order, limit, offset }) {
    const retentionOverIds = filters?.retentionOver
      ? await findRetentionOverLeadIds(new Date())
      : undefined
    return findLeadsPage({
      where: toWhere(filters, retentionOverIds),
      orderBy: personOrderBy(sort, order),
      take: limit,
      skip: offset,
    })
  },
  createSchema,
  create: ({ data }, ctx) =>
    writePerson(
      () =>
        createLead({
          ...data,
          details: data.details === undefined ? leadDetailsTemplate(data.origin) : data.details,
        }),
      ctx,
      WRITES.create,
      {},
    ),
  updateSchema,
  update: (input, ctx) => {
    const patch: LeadPatch = { ...input.fields, detailsSection: input.detailsSection }
    return writePerson(() => updateLead(input.id, patch), ctx, WRITES.update, {
      personId: input.id,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "crm",
      entity: "lead",
      id,
      label,
      // Lu au moment de l'appel : la conservation peut échoir entre `crm_query` et `crm_delete`.
      current: async () => {
        const facts = await findLeadDeletionFacts(id, new Date())
        return facts && { label: facts.label, refusal: leadRefusal(facts) }
      },
      run: () => deleteLead(id),
      ctx,
      texts: WRITES.delete,
      errorMessage: leadDeleteErrorMessage,
      invalidate: revalidatePersonLists,
      cascade: personCascade,
    }),
})
