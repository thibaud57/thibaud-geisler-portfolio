import { z } from "zod"

import { missionPhaseIdField, personIdSchema } from "@/lib/ids"
import { monthDaysField, optionalDateField, optionalTextField } from "@/lib/schemas/fields"
import { START_MONTH_PATTERN, startMonthToDate } from "@/lib/schemas/opportunity"

export const activityReportInputSchema = z.object({
  month: z
    .string()
    .trim()
    .regex(START_MONTH_PATTERN, { error: "Mois invalide" })
    .transform(startMonthToDate),
  phaseId: missionPhaseIdField("Choisissez une phase"),
  workedDays: monthDaysField(
    "Les jours travaillés sont requis",
    "Les jours travaillés se comptent par demi-journée",
  ),
  sentAt: optionalDateField,
  content: optionalTextField,
})

// Les destinataires s'écrivent avec le CRA : le formulaire porte les deux.
export const activityReportFormSchema = activityReportInputSchema.extend({
  recipientIds: z.array(personIdSchema),
})

export type ActivityReportInput = z.infer<typeof activityReportInputSchema>
export type ActivityReportFormInput = z.infer<typeof activityReportFormSchema>
