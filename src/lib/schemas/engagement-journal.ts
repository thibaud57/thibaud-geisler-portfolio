import { z } from "zod"

import { optionalTextField } from "@/lib/schemas/fields"
import { emptyToNull } from "@/lib/schemas/none-value"
import { monthField } from "@/lib/schemas/opportunity"

export const EXIT_ROLE_MAX_LENGTH = 120

export const engagementJournalInputSchema = z.object({
  exitRole: z
    .string()
    .trim()
    .max(EXIT_ROLE_MAX_LENGTH, `Le rôle de sortie tient en ${EXIT_ROLE_MAX_LENGTH} caractères`)
    .transform(emptyToNull),
  endMonth: monthField("Mois de fin invalide"),
  details: optionalTextField,
})

export type EngagementJournalInput = z.infer<typeof engagementJournalInputSchema>
