import { z } from "zod"

import { LoanDirection, LoanKind, LoanPhaseNature } from "@/generated/prisma/browser"
import { isPrivateLoan } from "@/lib/finances/loans"
import {
  companyIdSchema,
  loanBalanceIdSchema,
  loanDocumentIdSchema,
  loanIdSchema,
  loanPhaseIdSchema,
} from "@/lib/ids"
import {
  notesField,
  optionalDateField,
  optionalEuroCentsField,
  optionalId,
  optionalInt,
  optionalPercentBasisPointsField,
  optionalTextField,
  percentBasisPointsField,
  requiredDateField,
} from "@/lib/schemas/fields"

const CAPITAL_MESSAGE = "Saisissez un montant positif en euros"
const AMOUNT_MESSAGE = "Saisissez un montant en euros, zéro compris"
const CHARGE_DAY_MESSAGE = "Saisissez un jour entre 1 et 31"
const RATE_MESSAGE = "Saisissez un taux entre 0 et 100"

const amountField = optionalEuroCentsField(AMOUNT_MESSAGE, 0).pipe(
  z.number({ error: AMOUNT_MESSAGE }),
)

const insuranceField = optionalEuroCentsField(AMOUNT_MESSAGE, 0).transform((cents) => cents ?? 0)

const rateField = percentBasisPointsField(RATE_MESSAGE)

// La création et la modification envoient la même fiche entière, situation du moment comprise.
export const loanFormSchema = z
  .object({
    name: z.string().trim().min(1, "Le nom est requis"),
    kind: z.enum(LoanKind, { error: "Choisissez un type" }),
    direction: z.enum(LoanDirection, { error: "Indiquez qui prête" }),
    companyId: optionalId(companyIdSchema),
    counterpartyName: optionalTextField,
    capitalCents: optionalEuroCentsField(CAPITAL_MESSAGE).pipe(
      z.number({ error: CAPITAL_MESSAGE }),
    ),
    startedOn: requiredDateField,
    balanceCents: amountField,
    balanceOn: requiredDateField,
    paymentCents: amountField,
    insuranceCents: insuranceField,
    rateBp: rateField,
    chargeDay: optionalInt(1, 31, CHARGE_DAY_MESSAGE).pipe(z.number({ error: CHARGE_DAY_MESSAGE })),
    notes: notesField,
  })
  // Le champ de l'autre type n'est pas refusé : le domaine l'efface.
  .superRefine(
    ({ kind, companyId, counterpartyName }, ctx) => {
      if (isPrivateLoan(kind)) {
        if (counterpartyName === null) {
          ctx.addIssue({ path: ["counterpartyName"], code: "custom", message: "Saisissez un nom" })
        }
      } else if (companyId === null) {
        ctx.addIssue({
          path: ["companyId"],
          code: "custom",
          message: "Choisissez un établissement",
        })
      }
    },
    // Zod saute sinon ce contrôle dès qu'un autre champ est refusé : le message n'arriverait qu'au second envoi.
    { when: () => true },
  )

export type LoanFormInput = z.infer<typeof loanFormSchema>

export const loanPhaseSchema = z
  .object({
    nature: z.enum(LoanPhaseNature, { error: "Choisissez une nature" }),
    startsOn: requiredDateField,
    endsOn: optionalDateField,
    // Les champs désactivés d'une suspension ne sont pas envoyés : le vide y vaut zéro.
    rateBp: optionalPercentBasisPointsField(RATE_MESSAGE),
    paymentCents: optionalEuroCentsField(AMOUNT_MESSAGE, 0),
    insuranceCents: insuranceField,
  })
  .superRefine(({ nature, startsOn, endsOn, rateBp, paymentCents }, ctx) => {
    if (endsOn && endsOn < startsOn) {
      ctx.addIssue({
        path: ["endsOn"],
        code: "custom",
        message: "La fin ne peut pas précéder le début",
      })
    }
    const suspended = nature === "SUSPENSION"
    if (suspended && paymentCents) {
      ctx.addIssue({
        path: ["paymentCents"],
        code: "custom",
        message: "Une suspension ne porte aucune mensualité",
      })
    }
    if (!suspended && paymentCents === null) {
      ctx.addIssue({ path: ["paymentCents"], code: "custom", message: AMOUNT_MESSAGE })
    }
    if (!suspended && rateBp === null) {
      ctx.addIssue({ path: ["rateBp"], code: "custom", message: RATE_MESSAGE })
    }
  })
  .transform((phase) => ({
    ...phase,
    rateBp: phase.rateBp ?? 0,
    paymentCents: phase.paymentCents ?? 0,
  }))

export type LoanPhaseInput = z.infer<typeof loanPhaseSchema>

export const loanBalanceSchema = z.object({
  on: requiredDateField,
  balanceCents: amountField,
})

export type LoanBalanceInput = z.infer<typeof loanBalanceSchema>

export const loanDocumentFormSchema = z.object({
  file: z.instanceof(File, { error: "Choisissez un fichier à déposer" }),
})

export type LoanDocumentFormInput = z.infer<typeof loanDocumentFormSchema>

// Les ids des actions sur un enfant du prêt, nul à l'ajout.
export const loanPhaseTargetSchema = z.object({
  loanId: loanIdSchema,
  phaseId: loanPhaseIdSchema.nullable(),
})

export const loanPhaseRefSchema = z.object({ loanId: loanIdSchema, phaseId: loanPhaseIdSchema })

export const loanBalanceTargetSchema = z.object({
  loanId: loanIdSchema,
  balanceId: loanBalanceIdSchema.nullable(),
})

export const loanBalanceRefSchema = z.object({
  loanId: loanIdSchema,
  balanceId: loanBalanceIdSchema,
})

export const loanDocumentRefSchema = z.object({
  loanId: loanIdSchema,
  documentId: loanDocumentIdSchema,
})
