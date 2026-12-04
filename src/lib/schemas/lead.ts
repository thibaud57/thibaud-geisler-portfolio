import { z } from "zod"

import { LeadChannel, LeadInterest, LeadOrigin, LeadStatus } from "@/generated/prisma/browser"
import { QUALIFICATION_MAX, type QualificationField } from "@/lib/crm/lead-qualification"
import { optionalInt } from "@/lib/schemas/fields"
import { nullableEnumField, NONE_VALUE } from "@/lib/schemas/none-value"
import { personFields } from "@/lib/schemas/person"

export const LEAD_ORIGINS = Object.values(LeadOrigin)
export const LEAD_STATUSES = Object.values(LeadStatus)
export const LEAD_INTERESTS = Object.values(LeadInterest)
export const LEAD_CHANNELS = Object.values(LeadChannel)

// Un Select refuse value="" : le palier vide arrive par la sentinelle, `""` reste accepté (outil, import).
const pointField = (field: QualificationField) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === NONE_VALUE ? "" : value),
    optionalInt(0, QUALIFICATION_MAX[field], "Palier inconnu"),
  )

export const leadSchema = z.object({
  ...personFields,
  origin: z.enum(LeadOrigin, { error: "Choisissez une origine" }),
  status: z.enum(LeadStatus, { error: "Statut inconnu" }),
  interest: nullableEnumField(LEAD_INTERESTS, "Intérêt inconnu"),
  channel: nullableEnumField(LEAD_CHANNELS, "Canal inconnu"),
  budgetPoints: pointField("budgetPoints"),
  needPoints: pointField("needPoints"),
  authorityPoints: pointField("authorityPoints"),
  fitPoints: pointField("fitPoints"),
})

export type LeadInput = z.infer<typeof leadSchema>
