import { z } from "zod"

import { VatDeclarationKind } from "@/generated/prisma/browser"
import { declarationTrackingFields, refineDebit } from "@/lib/schemas/declaration-tracking"
import { optionalEuroCentsField, requiredDateField } from "@/lib/schemas/fields"

// Clé d'une période de TVA, stable même sans fiche stockée.
export const vatPeriodSchema = z.object({
  kind: z.enum(VatDeclarationKind),
  periodStart: requiredDateField,
})

export type VatPeriod = z.infer<typeof vatPeriodSchema>

// Un montant qui ne convient pas au type de la période se refuse dans le domaine, seul à le connaître.
export const vatDeclarationInputSchema = z
  .object({
    ...declarationTrackingFields,
    otherDeductibleCents: optionalEuroCentsField(
      "L'autre TVA déductible est un montant en euros",
      0,
    ),
    depositCents: optionalEuroCentsField("L'acompte est un montant positif en euros"),
  })
  .superRefine(refineDebit)

export type VatDeclarationInput = z.infer<typeof vatDeclarationInputSchema>
