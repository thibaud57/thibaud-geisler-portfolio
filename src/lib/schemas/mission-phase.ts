import { z } from "zod"

import { companyIdSchema, contractDocumentIdSchema } from "@/lib/ids"
import { requiredDateField, requiredHalfDaysField } from "@/lib/schemas/fields"
import { POSTGRES_INT_MAX } from "@/lib/schemas/opportunity"

export const missionPhaseInputSchema = z
  .object({
    label: z.string().trim().min(1, "Le libellé est requis"),
    contractorId: companyIdSchema,
    startDate: requiredDateField,
    endDate: requiredDateField,
    dailyRate: z
      .string()
      .trim()
      .min(1, "Le taux journalier est requis")
      .pipe(z.coerce.number<string>())
      .refine((value) => Number.isInteger(value) && value > 0 && value <= POSTGRES_INT_MAX, {
        error: `Le taux journalier est un nombre entier d'euros entre 1 et ${POSTGRES_INT_MAX}`,
      }),
    soldDays: requiredHalfDaysField(
      "Les jours vendus sont requis",
      "Les jours vendus se comptent par demi-journée, au moins une",
      0.5,
    ),
    documentId: z.preprocess(
      (value) => (value === "" ? null : value),
      contractDocumentIdSchema.nullable(),
    ),
  })
  .superRefine((phase, ctx) => {
    if (phase.endDate < phase.startDate) {
      ctx.addIssue({
        path: ["endDate"],
        code: "custom",
        message: "La fin ne peut pas précéder le début",
      })
    }
  })

export type MissionPhaseInput = z.infer<typeof missionPhaseInputSchema>
