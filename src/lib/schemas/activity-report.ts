import { z } from "zod"

import { missionPhaseIdField, personIdSchema } from "@/lib/ids"
import { optionalDateField, optionalTextField, requiredHalfDaysField } from "@/lib/schemas/fields"
import { START_MONTH_PATTERN, startMonthToDate } from "@/lib/schemas/opportunity"

const MAX_WORKED_DAYS = 31

export const activityReportInputSchema = z.object({
  month: z
    .string()
    .trim()
    .regex(START_MONTH_PATTERN, { error: "Mois invalide" })
    .transform(startMonthToDate),
  phaseId: missionPhaseIdField("Choisissez une phase"),
  workedDays: requiredHalfDaysField(
    "Les jours travaillés sont requis",
    "Les jours travaillés se comptent par demi-journée",
    0,
  ).refine((days) => days <= MAX_WORKED_DAYS, {
    error: `Un mois compte ${MAX_WORKED_DAYS} jours au plus`,
  }),
  sentAt: optionalDateField,
  content: optionalTextField,
})

// Les destinataires s'écrivent avec le CRA : le formulaire porte les deux.
export const activityReportFormSchema = activityReportInputSchema.extend({
  recipientIds: z.array(personIdSchema),
})

export const activityReportRecipientsFormSchema = activityReportFormSchema.pick({
  recipientIds: true,
})

export type ActivityReportInput = z.infer<typeof activityReportInputSchema>
export type ActivityReportFormInput = z.infer<typeof activityReportFormSchema>
export type ActivityReportRecipientsFormInput = z.infer<typeof activityReportRecipientsFormSchema>
