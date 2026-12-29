import { z } from "zod"

import { BankAccountKind } from "@/generated/prisma/browser"
import { companyIdField } from "@/lib/ids"
import { notesField, optionalSignedEuroCentsField, pastDayField } from "@/lib/schemas/fields"

const BALANCE_MESSAGE = "Saisissez un montant en euros, négatif pour un découvert"

// La création et la modification envoient la même fiche entière, jamais un patch.
export const bankAccountSchema = z.object({
  name: z.string().trim().min(1, "Le nom est requis"),
  companyId: companyIdField("Choisissez une banque"),
  kind: z.enum(BankAccountKind, { error: "Choisissez un type" }),
  balanceCents: optionalSignedEuroCentsField(BALANCE_MESSAGE).pipe(
    z.number({ error: BALANCE_MESSAGE }),
  ),
  balanceOn: pastDayField("Un solde ne peut pas être daté dans le futur."),
  notes: notesField,
})

export type BankAccountInput = z.infer<typeof bankAccountSchema>
