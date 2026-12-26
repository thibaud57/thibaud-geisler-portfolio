import "server-only"
import { z } from "zod"

import { ContactStatus, ContactType } from "@/generated/prisma/browser"
import type { Prisma } from "@/generated/prisma/client"
import { CONTACT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import { personIdSchema } from "@/lib/ids"
import {
  attachContact,
  createContact,
  deleteContact,
  updateContact,
  type ContactPatch,
} from "@/server/crm/contacts"
import { revalidatePersonLists } from "@/server/crm/person-guards"
import { withDays } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import { deleteRecord } from "@/server/mcp/results"
import { updateSchemaOf } from "@/server/mcp/update-input"
import {
  findContactByIdForAdmin,
  findContactDeletionFacts,
  findContactsPage,
} from "@/server/queries/contacts"

import { contactRefusal } from "../delete-refusals"
import {
  newPersonShape,
  PERSON_DOCS,
  personFieldShape,
  personFilterShape,
  personFilterWhere,
  personOrderBy,
} from "../person-fields"
import { rolesOf } from "../person-ref"
import { searchPersons } from "../person-search"
import { personCascade, personWrites, writePerson } from "../person-write-tool"

const entityField = z.literal("contact").describe('Type of CRM record: always "contact" here.')

const roleShape = {
  types: z.array(z.enum(ContactType)).describe("Kinds of relationship (e.g. CLIENT, MENTOR)."),
  status: z.enum(ContactStatus).describe("Status of the contact: ACTIF, INACTIF or A_RECONTACTER."),
} as const

const fieldShape = { ...personFieldShape, ...roleShape } as const

const promoteSchema = z
  .strictObject({
    fromLeadId: personIdSchema.describe(
      "Id of an existing lead to promote to contact. Get it from crm_search with the entity lead.",
    ),
    types: roleShape.types.default([]),
    status: roleShape.status.default("ACTIF"),
  })
  .describe("Promote an existing lead to contact: no person field is allowed with fromLeadId.")

const newContactSchema = z
  .strictObject({
    ...newPersonShape,
    types: roleShape.types.default([]),
    status: roleShape.status.default("ACTIF"),
    details: personFieldShape.details
      .optional()
      .describe(
        "Whole Details text in markdown. Omit it to get the standard contact template. null creates the contact without Details.",
      ),
  })
  .describe("Create a new person with the contact role. Only name is required.")

const DATA_HELP =
  "Give either { fromLeadId, types, status } to promote an existing lead, or the person fields (name required) to create a new contact, never both."

// L'union ne dit pas quelle branche corriger : le message nomme la branche que `fromLeadId` désigne, et ses écarts.
const createDataSchema = z.union([promoteSchema, newContactSchema], {
  error: (issue) => {
    const input: unknown = issue.input
    const promoting = typeof input === "object" && input !== null && "fromLeadId" in input
    const details = (issue.errors[promoting ? 0 : 1] ?? [])
      .map(({ path, message }) => `${path.join(".") || "data"}: ${message}`)
      .join("; ")
    return details === "" ? DATA_HELP : `${DATA_HELP} Problems found: ${details}`
  },
})

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged, null clears an optional field.")

const contactFilterSchema = z
  .strictObject({
    types: z
      .array(z.enum(ContactType))
      .min(1)
      .optional()
      .describe("Contacts having at least one of these types."),
    status: z.enum(ContactStatus).optional().describe("Only this status."),
    ...personFilterShape("contacts"),
  })
  .describe("Filters, combined with AND. types matches any of its values.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: contactFilterSchema.optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaOf(
  entityField,
  personIdSchema.describe("Id of the contact to update. Get it from crm_search first."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  personIdSchema.describe("Id of the contact to delete. Get it from crm_search first."),
)

function toWhere(filters: z.output<typeof querySchema>["filters"]): Prisma.ContactWhereInput {
  return {
    types: filters?.types ? { hasSome: filters.types } : undefined,
    status: filters?.status,
    person: personFilterWhere(filters),
  }
}

const WRITES = personWrites("contact")

export const contactEntity = defineEntity({
  entity: "contact",
  docs: {
    ...PERSON_DOCS,
    create:
      "A contact is created from its person fields, or by promoting an existing lead with { fromLeadId, types, status } and no person field.",
    delete:
      "A contact is named by its name, and refused while it is a correspondent of an interview, brought an opportunity or is a recipient of an activity report: the answer names the tool that detaches each (a sent report keeps its recipients: only the owner deletes that contact). Its person goes with its signals and prospecting actions, and is removed from the interviews it attended (they stay), unless it is also a lead; then only the contact role goes.",
  },
  search: (query) => searchPersons("contact", query),
  async fetch(id) {
    const contact = await findContactByIdForAdmin(personIdSchema.parse(id))
    if (!contact) return null

    const { hasLeadRole, ...record } = contact
    return {
      ...withDays(record, ["metAt"]),
      roles: rolesOf({ lead: hasLeadRole, contact: true }),
    }
  },
  // Sans masque à poser : une opposition supprime le rôle contact
  async labelOf(id) {
    const facts = await findContactDeletionFacts(personIdSchema.parse(id))
    return facts && { label: facts.label }
  },
  querySchema,
  query: ({ filters, sort, order, limit, offset }) =>
    findContactsPage({
      where: toWhere(filters),
      orderBy: personOrderBy(sort, order),
      take: limit,
      skip: offset,
    }),
  createSchema,
  create: ({ data }, ctx) =>
    "fromLeadId" in data
      ? writePerson(
          () => attachContact(data.fromLeadId, { types: data.types, status: data.status }),
          ctx,
          WRITES.create,
          { personId: data.fromLeadId },
        )
      : writePerson(
          () =>
            createContact({
              ...data,
              details: data.details === undefined ? CONTACT_DETAILS_TEMPLATE : data.details,
            }),
          ctx,
          WRITES.create,
          {},
        ),
  updateSchema,
  update: (input, ctx) => {
    const patch: ContactPatch = { ...input.fields, detailsSection: input.detailsSection }
    return writePerson(() => updateContact(input.id, patch), ctx, WRITES.update, {
      personId: input.id,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "crm",
      entity: "contact",
      id,
      label,
      current: async () => {
        const facts = await findContactDeletionFacts(id)
        return facts && { label: facts.label, refusal: contactRefusal(facts) }
      },
      run: () => deleteContact(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidatePersonLists,
      cascade: personCascade,
    }),
})
