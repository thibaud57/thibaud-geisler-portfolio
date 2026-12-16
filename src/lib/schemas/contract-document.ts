import { z } from "zod"

import { ContractDocumentKind } from "@/generated/prisma/browser"
import { optionalDateField, optionalTextField } from "@/lib/schemas/fields"

export const contractDocumentInputSchema = z.object({
  kind: z.enum(ContractDocumentKind),
  reference: optionalTextField,
  signedAt: optionalDateField,
})

export type ContractDocumentInput = z.infer<typeof contractDocumentInputSchema>
