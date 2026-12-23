import type { z } from "zod"

import { notesField, optionalDateField } from "@/lib/schemas/fields"

// Suivi commun aux déclarations URSSAF et TVA ; un champ vide efface.
export const declarationTrackingFields = {
  declaredOn: optionalDateField,
  debitedOn: optionalDateField,
  dueOn: optionalDateField,
  notes: notesField,
}

interface DeclarationDates {
  readonly declaredOn: Date | null
  readonly debitedOn: Date | null
}

// Nul quand l'ordre est respecté. Le domaine le contrôle aussi, sur les valeurs fusionnées d'une modification.
export function debitIssue({ declaredOn, debitedOn }: DeclarationDates): string | null {
  if (debitedOn === null) return null
  if (declaredOn === null) return "Saisissez d'abord la date de déclaration"
  return debitedOn < declaredOn ? "Le prélèvement ne peut pas précéder la déclaration" : null
}

export function refineDebit<T extends DeclarationDates>(dates: T, ctx: z.RefinementCtx<T>): void {
  const message = debitIssue(dates)
  if (message !== null) ctx.addIssue({ code: "custom", path: ["debitedOn"], message })
}
