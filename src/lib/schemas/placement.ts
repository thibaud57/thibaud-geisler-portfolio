import { z } from "zod"

import { PlacementCategory, PlacementStatus } from "@/generated/prisma/browser"
import { zonedToday } from "@/lib/date-time"
import { lacksPaymentDay, targetShareIssue, type TargetShareIssue } from "@/lib/finances/placements"
import {
  companyIdField,
  placementIdField,
  placementIdSchema,
  placementStatementIdSchema,
} from "@/lib/ids"
import {
  amountField,
  amountOrZeroField,
  monthDayField,
  notesField,
  optionalInt,
  optionalSignedEuroCentsField,
  requiredDateField,
} from "@/lib/schemas/fields"

const PAID_IN_MESSAGE = "Saisissez un montant en euros, négatif pour un retrait"
const TARGET_SHARE_MESSAGE = "Saisissez une cible entière entre 1 et 100"

// Le domaine refuse aussi ces cas.
export const PAYMENT_DAY_MISSING_MESSAGE = "Indiquez le jour du versement."
export const TARGET_SHARE_ISSUE_MESSAGES: Record<TargetShareIssue, string> = {
  target_missing: "Indiquez la cible de ce placement.",
  target_not_allowed: "L'épargne et la retraite n'ont pas de cible.",
}
export const STATEMENT_IN_FUTURE_MESSAGE = "Un relevé ne peut pas être daté dans le futur."

// La création et la modification envoient la même fiche entière, jamais un patch.
export const placementSchema = z
  .object({
    name: z.string().trim().min(1, "Le nom est requis"),
    companyId: companyIdField("Choisissez un établissement"),
    category: z.enum(PlacementCategory, { error: "Choisissez une catégorie" }),
    vehicle: z.string().trim().min(1, "Le support est requis"),
    monthlyPaymentCents: amountOrZeroField,
    paymentDay: monthDayField,
    targetShare: optionalInt(1, 100, TARGET_SHARE_MESSAGE),
    status: z.enum(PlacementStatus, { error: "Choisissez un statut" }),
    notes: notesField,
  })
  .superRefine(
    (placement, ctx) => {
      if (lacksPaymentDay(placement)) {
        ctx.addIssue({
          path: ["paymentDay"],
          code: "custom",
          message: PAYMENT_DAY_MISSING_MESSAGE,
        })
      }
      const issue = targetShareIssue(placement)
      if (issue) {
        ctx.addIssue({
          path: ["targetShare"],
          code: "custom",
          message: TARGET_SHARE_ISSUE_MESSAGES[issue],
        })
      }
    },
    // Zod saute sinon ce contrôle dès qu'un autre champ est refusé : le message n'arriverait qu'au second envoi.
    { when: () => true },
  )

export type PlacementInput = z.infer<typeof placementSchema>

export const statementSchema = z.object({
  placementId: placementIdField("Choisissez un placement"),
  valueCents: amountField,
  on: requiredDateField.refine((on) => on <= zonedToday(new Date()), {
    error: STATEMENT_IN_FUTURE_MESSAGE,
  }),
  paidInCents: optionalSignedEuroCentsField(PAID_IN_MESSAGE),
})

export type StatementInput = z.infer<typeof statementSchema>

export const statementRefSchema = z.object({
  placementId: placementIdSchema,
  statementId: placementStatementIdSchema,
})
