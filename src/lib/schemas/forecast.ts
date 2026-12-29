import { z } from "zod"

import {
  leaveExceedsWorkingDays,
  MAX_DAYS_PER_WEEK,
  MIN_DAYS_PER_WEEK,
} from "@/lib/finances/scenarios"
import {
  dailyRateField,
  monthDaysField,
  notesField,
  optionalInt,
  requiredDateField,
  requiredHalfDaysField,
} from "@/lib/schemas/fields"

// Un jour quelconque du mois visé : l'écriture le ramène au premier.
export const forecastMonthSchema = requiredDateField

export const forecastAdjustmentSchema = z.object({
  days: monthDaysField(
    "Les jours facturés sont requis",
    "Les jours facturés se comptent par demi-journée",
  ),
  dailyRate: dailyRateField,
  notes: notesField,
})

// Le formulaire porte le mois en champ caché.
export const forecastAdjustmentFormSchema = forecastAdjustmentSchema.extend({
  month: forecastMonthSchema,
})

const DAYS_PER_WEEK_MESSAGE = "Les jours par semaine vont de 0,5 à 5, par demi-journée"

export const DAYS_IN_YEAR = 366

function yearDaysField(minimum: number, message: string) {
  return optionalInt(minimum, DAYS_IN_YEAR, message).pipe(z.number({ error: message }))
}

export const forecastScenarioSchema = z
  .object({
    name: z.string().trim().min(1, "Le nom est requis"),
    daysPerWeek: requiredHalfDaysField(
      "Les jours par semaine sont requis",
      DAYS_PER_WEEK_MESSAGE,
      MIN_DAYS_PER_WEEK,
    ).refine((days) => days <= MAX_DAYS_PER_WEEK, { error: DAYS_PER_WEEK_MESSAGE }),
    dailyRate: dailyRateField,
    workingDays: yearDaysField(1, `Les jours ouvrés vont de 1 à ${DAYS_IN_YEAR}`),
    leaveDays: yearDaysField(0, `Les jours de congés vont de 0 à ${DAYS_IN_YEAR}`),
    notes: notesField,
  })
  .superRefine((scenario, ctx) => {
    if (leaveExceedsWorkingDays(scenario)) {
      ctx.addIssue({
        path: ["leaveDays"],
        code: "custom",
        message: "Les congés ne peuvent pas dépasser les jours ouvrés",
      })
    }
  })

export type ForecastAdjustmentInput = z.infer<typeof forecastAdjustmentSchema>
export type ForecastAdjustmentFormInput = z.infer<typeof forecastAdjustmentFormSchema>
export type ForecastScenarioInput = z.infer<typeof forecastScenarioSchema>
