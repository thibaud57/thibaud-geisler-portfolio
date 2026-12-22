import { z } from "zod"

import { InvoiceUnit } from "@/generated/prisma/browser"
import { activityReportIdSchema } from "@/lib/ids"
import {
  dailyRateField,
  notesField,
  optionalDateField,
  optionalEuroCentsField,
  optionalPercentBasisPointsField,
  requiredDateField,
  twoDecimalsField,
} from "@/lib/schemas/fields"

const QUANTITY_MESSAGE = "La quantité est un nombre positif, à deux décimales au plus"

// Le domaine refuse aussi ces deux cas, sur les valeurs fusionnées d'une modification.
export const PAID_BEFORE_ISSUE_MESSAGE = "Le paiement ne peut pas précéder l'émission"
export const VAT_BASE_WITHOUT_RATE_MESSAGE = "Une base soumise demande un taux de TVA positif"

const quantityField = twoDecimalsField(QUANTITY_MESSAGE).refine((quantity) => quantity > 0, {
  error: QUANTITY_MESSAGE,
})

// Sans défaut : en Zod 4, un défaut s'applique aussi à une clé absente d'un patch.
const invoiceFields = z.object({
  number: z.string().trim().min(1, "Le numéro est requis"),
  issuedOn: requiredDateField,
  paidOn: optionalDateField,
  unit: z.enum(InvoiceUnit),
  quantity: quantityField,
  dailyRate: dailyRateField,
  vatRateBp: optionalPercentBasisPointsField("Le taux de TVA va de 0 à 100 %"),
  vatBaseCents: optionalEuroCentsField("La base soumise est un montant positif en euros"),
  notes: notesField,
})

type CrossCheckedFields = Partial<
  Pick<z.infer<typeof invoiceFields>, "issuedOn" | "paidOn" | "vatRateBp" | "vatBaseCents">
>

// Un champ absent du patch ne se contrôle pas ici.
const checkConsistency = (
  invoice: CrossCheckedFields,
  ctx: z.RefinementCtx<CrossCheckedFields>,
): void => {
  if (invoice.issuedOn && invoice.paidOn && invoice.paidOn < invoice.issuedOn) {
    ctx.addIssue({
      path: ["paidOn"],
      code: "custom",
      message: PAID_BEFORE_ISSUE_MESSAGE,
    })
  }
  if (invoice.vatBaseCents && invoice.vatRateBp !== undefined && !invoice.vatRateBp) {
    ctx.addIssue({
      path: ["vatBaseCents"],
      code: "custom",
      message: VAT_BASE_WITHOUT_RATE_MESSAGE,
    })
  }
}

// À la création, un champ vide vaut « absent » : jours par défaut, le reste repris du CRA et de la phase.
const emptyAsAbsent = (value: unknown) => (value === "" ? undefined : value)

export const invoiceCreateSchema = invoiceFields
  .extend({
    activityReportId: activityReportIdSchema,
    unit: z.preprocess(emptyAsAbsent, invoiceFields.shape.unit.default("JOUR")),
    quantity: z.preprocess(emptyAsAbsent, quantityField.optional()),
    dailyRate: z.preprocess(emptyAsAbsent, dailyRateField.optional()),
  })
  .superRefine(checkConsistency)

export const invoiceUpdateSchema = invoiceFields.partial().superRefine(checkConsistency)

export type InvoiceCreateInput = z.infer<typeof invoiceCreateSchema>
export type InvoiceUpdateInput = z.infer<typeof invoiceUpdateSchema>
