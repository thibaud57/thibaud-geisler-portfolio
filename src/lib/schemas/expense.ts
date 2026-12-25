import { z } from "zod"

import { ExpenseCategory, ExpenseFrequency, ExpenseUsage } from "@/generated/prisma/browser"
import { companyIdSchema } from "@/lib/ids"
import {
  notesField,
  optionalDateField,
  optionalEuroCentsField,
  optionalId,
} from "@/lib/schemas/fields"

const AMOUNT_MESSAGE = "Saisissez un montant positif en euros"

// La création et la modification envoient la même fiche entière, jamais un patch.
export const expenseSchema = z
  .object({
    name: z.string().trim().min(1, "Le nom est requis"),
    companyId: optionalId(companyIdSchema),
    usage: z.enum(ExpenseUsage, { error: "Choisissez un usage" }),
    category: z.enum(ExpenseCategory, { error: "Choisissez une catégorie" }),
    frequency: z.enum(ExpenseFrequency, { error: "Choisissez une fréquence" }),
    amountCents: optionalEuroCentsField(AMOUNT_MESSAGE).pipe(z.number({ error: AMOUNT_MESSAGE })),
    firstChargeOn: optionalDateField,
    endsOn: optionalDateField,
    notes: notesField,
  })
  .superRefine(({ firstChargeOn, endsOn }, ctx) => {
    if (firstChargeOn && endsOn && endsOn < firstChargeOn) {
      ctx.addIssue({
        path: ["endsOn"],
        code: "custom",
        message: "La fin ne peut pas précéder le premier prélèvement",
      })
    }
  })

export type ExpenseInput = z.infer<typeof expenseSchema>
