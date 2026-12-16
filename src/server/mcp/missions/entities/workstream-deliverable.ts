import "server-only"
import { z } from "zod"

import { DeliverableStatus } from "@/generated/prisma/browser"
import { zonedToday } from "@/lib/date-time"
import { workstreamDeliverableIdSchema, workstreamIdSchema } from "@/lib/ids"
import type { DeliverableInput } from "@/lib/schemas/workstream-items"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, fileCascade } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, toolError, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  addDeliverable,
  deleteDeliverable,
  updateDeliverable,
} from "@/server/missions/workstream-deliverables"
import {
  findDeliverableFileForAdmin,
  findWorkstreamItemForAdmin,
  findWorkstreamItemsForAdmin,
} from "@/server/queries/workstreams"

import { revalidateMissionPages } from "../invalidate"
import { pageOf } from "../paging"
import { deliverableView } from "../views"
import { itemErrorMessage } from "../item-errors"
import { withId } from "../with-id"

const entityField = z
  .literal("workstream-deliverable")
  .describe('Type of mission follow-up record: always "workstream-deliverable" here.')

const BOTH_LOCATIONS = "Send at most one of url and reference: a deliverable has one location."

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  label: z.string().trim().min(1).describe("Label of the deliverable."),
  group: z
    .string()
    .trim()
    .min(1, "Pass null to clear the group.")
    .nullable()
    .describe("Group the deliverable is listed under. null clears it."),
  status: z
    .enum(DeliverableStatus)
    .describe(
      `Status: ${Object.values(DeliverableStatus).join(", ")}. Default at creation: PREVU. Its day is set today.`,
    ),
  url: z
    .url({
      protocol: /^https?$/,
      error: "Expected a web address starting with http:// or https://.",
    })
    .describe(
      "Address of the deliverable, http or https. Replaces its reference or its file. Send at most one of url and reference.",
    ),
  reference: z
    .string()
    .trim()
    .min(1)
    .describe(
      "Text reference of the deliverable (document name, path). Replaces its address or its file. Send at most one of url and reference.",
    ),
} as const

const atMostOneLocation = (
  fields: { url?: string; reference?: string },
  ctx: z.RefinementCtx,
): void => {
  if (fields.url !== undefined && fields.reference !== undefined) {
    ctx.addIssue({ code: "custom", path: ["reference"], message: BOTH_LOCATIONS })
  }
}

const createDataSchema = z
  .strictObject({
    workstreamId: workstreamIdSchema.describe(
      "Id of the workstream. Get it from missions_query (entity workstream).",
    ),
    label: fieldShape.label,
    group: fieldShape.group.default(null),
    status: fieldShape.status.optional(),
    url: fieldShape.url.optional(),
    reference: fieldShape.reference.optional(),
  })
  .superRefine(atMostOneLocation)
  .describe("Fields of the deliverable to create. Only workstreamId and label are required.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .superRefine(atMostOneLocation)
  .describe("Fields to change. A field left out stays unchanged, null clears group.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      workstreamId: workstreamIdSchema.describe(
        "The workstream whose deliverables to list. Required.",
      ),
    })
    .describe("Filters. workstreamId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  workstreamDeliverableIdSchema.describe(
    "Id of the deliverable to update. Get it from missions_fetch.",
  ),
  updateFieldsSchema,
)

const locationOf = ({
  url,
  reference,
}: {
  url?: string
  reference?: string
}): DeliverableInput["location"] | undefined => {
  if (url !== undefined) return { kind: "url", url }
  return reference === undefined ? undefined : { kind: "reference", reference }
}

const deleteSchema = deleteSchemaOf(
  entityField,
  workstreamDeliverableIdSchema.describe(
    "Id of the deliverable to delete. Get it from missions_fetch.",
  ),
)

const FILE_HELD_REFUSAL =
  "This deliverable holds a file, and a new address or reference would remove it. Replace the file with missions_upload, or delete the deliverable with missions_delete."

const WRITES = writeTexts(
  { prefix: "missions", key: "workstream_deliverable", noun: "deliverable" },
  "Call missions_fetch on the workstream to check whether the deliverable was created before retrying.",
)

export const workstreamDeliverableEntity = defineEntity({
  entity: "workstream-deliverable",
  docs: {
    fetch:
      "For a deliverable: label, group, status and its day, address or reference, file name and size, and the id of its workstream.",
    queryRow:
      "for a deliverable (filter workstreamId, required) id, label, group, status, address or reference and file name",
    querySort: "The deliverables of a workstream are listed in creation order.",
    create:
      "For a deliverable: workstreamId and label are required, with at most one of url and reference. Its file is deposited with missions_upload.",
    update:
      "For a deliverable: fields (label, group, status, url, reference). Sending url or reference replaces the previous location, a file included.",
    delete: "A deliverable is named by its label, and its file is removed with it.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const deliverable = await findWorkstreamItemForAdmin("workstream-deliverable", id)
    return deliverable && deliverableView(deliverable)
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const deliverables = await findWorkstreamItemsForAdmin(
      "workstream-deliverable",
      filters.workstreamId,
    )
    return pageOf(deliverables, { order, limit, offset }, deliverableView)
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { workstreamId, url, reference, ...rest } = data
    return writeRecord({
      run: () =>
        addDeliverable(
          workstreamId,
          { ...rest, location: locationOf({ url, reference }) ?? { kind: "none" } },
          zonedToday(new Date()),
        ),
      ctx,
      texts: WRITES.create,
      logContext: { workstreamId },
      errorMessage: (error) => itemErrorMessage(error, "deliverable"),
      invalidate: revalidateMissionPages,
      ...byId,
    })
  },
  updateSchema,
  update: async ({ id, fields = {} }, ctx) => {
    const { url, reference, ...rest } = fields
    const location = locationOf({ url, reference })
    // Un nouvel emplacement retire le fichier de R2 : aucun agent ne supprime un fichier sans passer par `missions_delete`.
    if (location !== undefined && (await findDeliverableFileForAdmin(id)) !== null) {
      return toolError(FILE_HELD_REFUSAL)
    }
    return writeRecord({
      run: async () =>
        withId(
          await updateDeliverable(
            id,
            { ...rest, ...(location && { location }) },
            zonedToday(new Date()),
          ),
          id,
        ),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: (error) => itemErrorMessage(error, "deliverable"),
      invalidate: revalidateMissionPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "missions",
      entity: "workstream-deliverable",
      id,
      label,
      current: async () => {
        const item = await findWorkstreamItemForAdmin("workstream-deliverable", id)
        return item && { label: item.label, refusal: null }
      },
      run: () => deleteDeliverable(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateMissionPages,
      cascade: ({ removedFiles }) => fileCascade(removedFiles),
    }),
})
