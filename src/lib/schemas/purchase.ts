import { z } from "zod"

import { PurchaseCategory, PurchaseVatKind } from "@/generated/prisma/browser"
import { PROFESSIONAL_SHARE_RANGE, vatAmountIssue } from "@/lib/comptabilite/purchases"
import { expenseIdSchema } from "@/lib/ids"
import {
  notesField,
  optionalDateField,
  optionalEuroCentsField,
  optionalId,
  optionalTextField,
  requiredDateField,
} from "@/lib/schemas/fields"

const HT_MESSAGE = "Le total HT est un montant positif en euros"
const { min: SHARE_MIN, max: SHARE_MAX } = PROFESSIONAL_SHARE_RANGE
const SHARE_MESSAGE = `La part professionnelle est un nombre entier de ${SHARE_MIN} à ${SHARE_MAX}`

// Le domaine refuse aussi ces deux cas, sur les valeurs fusionnées d'une modification.
export const VAT_REQUIRED_MESSAGE = "Recopiez la TVA de la facture"
export const VAT_TOO_HIGH_MESSAGE = "La TVA dépasse 20 % du HT : vérifiez les deux montants"

const VAT_ISSUE_MESSAGES = {
  vat_required: VAT_REQUIRED_MESSAGE,
  vat_too_high: VAT_TOO_HIGH_MESSAGE,
} as const

// Sans défaut : en Zod 4, un défaut s'applique aussi à une clé absente d'un patch.
const purchaseFields = z.object({
  label: z.string().trim().min(1, "L'objet est requis"),
  supplier: z.string().trim().min(1, "Le fournisseur est requis"),
  invoiceNumber: optionalTextField,
  expenseId: optionalId(expenseIdSchema),
  category: z.enum(PurchaseCategory, { error: "Choisissez une catégorie" }),
  vatKind: z.enum(PurchaseVatKind, { error: "Choisissez le type de TVA" }),
  htCents: optionalEuroCentsField(HT_MESSAGE).pipe(z.number({ error: HT_MESSAGE })),
  vatCents: optionalEuroCentsField("La TVA est un montant en euros", 0),
  professionalShare: z
    .string()
    .trim()
    .regex(/^\d+$/, { error: SHARE_MESSAGE })
    .transform(Number)
    .refine((share) => share >= SHARE_MIN && share <= SHARE_MAX, { error: SHARE_MESSAGE }),
  issuedOn: requiredDateField,
  paidOn: optionalDateField,
  notes: notesField,
})

type CrossCheckedFields = Partial<
  Pick<z.infer<typeof purchaseFields>, "vatKind" | "htCents" | "vatCents">
>

// Un champ absent du patch ne se contrôle pas ici.
const checkVat = (
  { vatKind, htCents, vatCents }: CrossCheckedFields,
  ctx: z.RefinementCtx<CrossCheckedFields>,
): void => {
  // Un HT nul est déjà refusé sur son champ : la TVA ne s'y compare pas.
  const issue = vatAmountIssue(vatKind, htCents === 0 ? undefined : htCents, vatCents)
  if (issue !== null) {
    ctx.addIssue({ path: ["vatCents"], code: "custom", message: VAT_ISSUE_MESSAGES[issue] })
  }
}

export const purchaseCreateSchema = purchaseFields.superRefine(checkVat)

export const purchaseUpdateSchema = purchaseFields.partial().superRefine(checkVat)

export type PurchaseCreateInput = z.infer<typeof purchaseCreateSchema>
export type PurchaseUpdateInput = z.infer<typeof purchaseUpdateSchema>
