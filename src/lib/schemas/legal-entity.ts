import { z } from "zod"

import {
  CAPITAL_CURRENCIES,
  LEGAL_FORMS,
  VAT_REGIMES,
  VAT_RETURN_FREQUENCIES,
} from "@/lib/crm/legal-entities"
import { optionalDateField, optionalTextField } from "@/lib/schemas/fields"
import {
  emptyToNull,
  NONE_VALUE,
  nullableEnumField,
  nullifyNoneValue,
} from "@/lib/schemas/none-value"

const optionalText = optionalTextField.optional()

// Bornes et motifs partagés avec l'entrée de l'outil MCP crm_create et crm_update.
export const LEGAL_ENTITY_NAME_MAX_LENGTH = 160
export const SIRET_PATTERN = /^\d{14}$/
export const VAT_NUMBER_PATTERN = /^[A-Z]{2}[A-Z0-9]{8,12}$/
// `capitalAmount` est un `Int` Postgres sur 32 bits.
export const CAPITAL_AMOUNT_MAX = 2_147_483_647

const nullableEnum = <T extends string>(values: readonly T[], error: string) =>
  nullableEnumField(values, error).optional()

export const legalEntityFields = {
  legalEntityName: z
    .string()
    .trim()
    .max(
      LEGAL_ENTITY_NAME_MAX_LENGTH,
      `La raison sociale ne peut pas dépasser ${LEGAL_ENTITY_NAME_MAX_LENGTH} caractères`,
    )
    .optional(),
  legalEntityStatusKey: nullableEnum(LEGAL_FORMS, "Forme juridique inconnue"),
  legalEntitySiret: z
    .string()
    .transform((value) => value.replace(/\s/g, ""))
    .refine((value) => value === "" || SIRET_PATTERN.test(value), {
      error: "Le SIRET compte 14 chiffres",
    })
    .transform(emptyToNull)
    .optional(),
  legalEntityVatNumber: z
    .string()
    .transform((value) => value.replace(/\s/g, "").toUpperCase())
    .refine((value) => value === "" || VAT_NUMBER_PATTERN.test(value), {
      error: "Le numéro de TVA commence par deux lettres, suivies de 8 à 12 caractères",
    })
    .transform(emptyToNull)
    .optional(),
  // Les champs de TVA appartiennent au Publisher, ils ne comptent jamais comme une valeur de l'entité.
  legalEntityVatLiableSince: optionalDateField.optional(),
  legalEntityVatRegime: nullableEnum(VAT_REGIMES, "Régime de TVA inconnu"),
  legalEntityVatRegimeSince: optionalDateField.optional(),
  legalEntityVatReturnFrequency: nullableEnum(VAT_RETURN_FREQUENCIES, "Périodicité inconnue"),
  legalEntityRcsCity: optionalText,
  legalEntityRcsNumber: optionalText,
  legalEntityPhone: optionalText,
  legalEntityCapitalAmount: z
    .string()
    .trim()
    .refine((value) => value === "" || /^\d+$/.test(value), {
      error: "Le capital est un nombre entier",
    })
    .transform((value) => (value === "" ? null : Number(value)))
    .refine((value) => value === null || value <= CAPITAL_AMOUNT_MAX, {
      error: `Le capital ne peut pas dépasser ${CAPITAL_AMOUNT_MAX}`,
    })
    .optional(),
  legalEntityCapitalCurrency: nullableEnum(CAPITAL_CURRENCIES, "Devise inconnue"),
  legalEntityStreet: optionalText,
  legalEntityPostalCode: optionalText,
  legalEntityCity: optionalText,
  legalEntityCountry: z
    .string()
    .trim()
    .transform((value) => nullifyNoneValue(value, NONE_VALUE))
    .refine((value) => value === null || /^[A-Z]{2}$/.test(value), { error: "Pays inconnu" })
    .optional(),
}

type LegalEntityValues = z.output<z.ZodObject<typeof legalEntityFields>>

const ADDRESS_FIELDS = [
  "legalEntityStreet",
  "legalEntityPostalCode",
  "legalEntityCity",
  "legalEntityCountry",
] as const

// La devise (toujours un défaut non vide) et les champs de TVA (propres au Publisher) ne comptent pas.
const ENTITY_FIELDS = [
  "legalEntityName",
  ...ADDRESS_FIELDS,
  "legalEntityStatusKey",
  "legalEntitySiret",
  "legalEntityVatNumber",
  "legalEntityRcsCity",
  "legalEntityRcsNumber",
  "legalEntityPhone",
  "legalEntityCapitalAmount",
] as const

// Un capital de 0 est une valeur : un test de véracité le ferait passer pour vide.
function isFilled(value: unknown): boolean {
  return value !== null && value !== undefined && value !== ""
}

export function refineLegalEntity(data: LegalEntityValues, ctx: z.RefinementCtx): void {
  const issue = (path: keyof LegalEntityValues, message: string) => {
    ctx.addIssue({ code: "custom", path: [path], message })
  }

  if (ENTITY_FIELDS.some((field) => isFilled(data[field]))) {
    if (!data.legalEntityName) issue("legalEntityName", "La raison sociale est requise")
    for (const field of ADDRESS_FIELDS) {
      if (!data[field]) issue(field, "Requis pour un siège complet")
    }
  }

  // La date et le régime vont ensemble : le numéro de TVA motive l'assujettissement.
  if (data.legalEntityVatLiableSince && !data.legalEntityVatRegime) {
    issue("legalEntityVatRegime", "Choisissez le régime")
  }
  if (data.legalEntityVatRegime && !data.legalEntityVatLiableSince) {
    issue("legalEntityVatLiableSince", "La date d'assujettissement est requise")
  }
  if (data.legalEntityVatLiableSince && data.legalEntityVatRegime && !data.legalEntityVatNumber) {
    issue("legalEntityVatNumber", "Le numéro de TVA est requis une fois assujetti")
  }

  if (data.legalEntityVatRegime === "REEL_NORMAL" && !data.legalEntityVatReturnFrequency) {
    issue("legalEntityVatReturnFrequency", "Choisissez la périodicité des CA3")
  }
  if (data.legalEntityVatRegime !== "REEL_NORMAL" && data.legalEntityVatReturnFrequency) {
    issue("legalEntityVatReturnFrequency", "La périodicité des CA3 ne vaut qu'au réel normal")
  }
  if (data.legalEntityVatRegimeSince && !data.legalEntityVatLiableSince) {
    issue("legalEntityVatRegimeSince", "À laisser vide sans assujettissement")
  }
  if (
    data.legalEntityVatLiableSince &&
    data.legalEntityVatRegimeSince &&
    data.legalEntityVatRegimeSince < data.legalEntityVatLiableSince
  ) {
    issue("legalEntityVatRegimeSince", "Le régime ne peut pas précéder l'assujettissement")
  }
}
