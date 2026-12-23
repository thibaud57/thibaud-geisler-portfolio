import { z } from "zod"

import { declarationTrackingFields, refineDebit } from "@/lib/schemas/declaration-tracking"

export const urssafDeclarationInputSchema = z
  .object(declarationTrackingFields)
  .superRefine(refineDebit)

export type UrssafDeclarationInput = z.infer<typeof urssafDeclarationInputSchema>
