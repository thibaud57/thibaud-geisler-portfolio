import { z } from "zod"

import {
  optionalInt,
  percentBasisPointsField,
  POSTGRES_INT_MAX,
  requiredDateField,
} from "@/lib/schemas/fields"

export const MICRO_CEILING_MAX_EUROS = Math.floor(POSTGRES_INT_MAX / 100)

export const microCeilingField = optionalInt(
  1,
  MICRO_CEILING_MAX_EUROS,
  "Le plafond est un nombre entier d'euros supérieur à zéro",
).transform((euros) => (euros === null ? null : euros * 100))

export const accountingRateInputSchema = z.object({
  validFrom: requiredDateField,
  contributionRateBp: percentBasisPointsField("Le taux de cotisations va de 0 à 100 %"),
  withAcre: z.stringbool(),
  taxProvisionRateBp: percentBasisPointsField("Le taux de provision va de 0 à 100 %"),
  microCeilingCents: microCeilingField,
})

export type AccountingRateInput = z.infer<typeof accountingRateInputSchema>
