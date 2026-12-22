import { z } from "zod"

import { percentBasisPointsField, requiredDateField } from "@/lib/schemas/fields"

export const accountingRateInputSchema = z.object({
  validFrom: requiredDateField,
  contributionRateBp: percentBasisPointsField("Le taux de cotisations va de 0 à 100 %"),
  withAcre: z.stringbool(),
  taxProvisionRateBp: percentBasisPointsField("Le taux de provision va de 0 à 100 %"),
})

export type AccountingRateInput = z.infer<typeof accountingRateInputSchema>
