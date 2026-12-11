import { z } from "zod"

import { companyIdSchema, contractDocumentIdSchema } from "@/lib/ids"
import { contractDocumentInputSchema } from "@/lib/schemas/contract-document"
import { requiredDateField, requiredHalfDaysField } from "@/lib/schemas/fields"
import { POSTGRES_INT_MAX } from "@/lib/schemas/opportunity"

// Sans la pièce : le formulaire la porte dans son bloc `document`, une seule source pour l'id de la pièce de la phase.
const missionPhaseFields = z.object({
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
})

const checkPeriod = (
  phase: { startDate: Date; endDate: Date },
  ctx: z.RefinementCtx<{ startDate: Date; endDate: Date }>,
): void => {
  if (phase.endDate < phase.startDate) {
    ctx.addIssue({
      path: ["endDate"],
      code: "custom",
      message: "La fin ne peut pas précéder le début",
    })
  }
}

export const missionPhaseInputSchema = missionPhaseFields
  .extend({
    documentId: z.preprocess(
      (value) => (value === "" ? null : value),
      contractDocumentIdSchema.nullable(),
    ),
  })
  .superRefine(checkPeriod)

export type MissionPhaseInput = z.infer<typeof missionPhaseInputSchema>

export const phaseDocumentSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("none") }),
  z.object({
    mode: z.literal("existing"),
    id: contractDocumentIdSchema,
    version: z.string().min(1),
    fields: contractDocumentInputSchema,
  }),
  z.object({ mode: z.literal("new"), fields: contractDocumentInputSchema }),
])

export const phaseFormSchema = z.object({
  phase: missionPhaseFields.superRefine(checkPeriod),
  document: phaseDocumentSchema,
})

export type PhaseDocumentInput = z.infer<typeof phaseDocumentSchema>
export type PhaseFormInput = z.infer<typeof phaseFormSchema>
