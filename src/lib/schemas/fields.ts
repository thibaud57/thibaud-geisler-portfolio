import { z } from "zod"

import { isoDayToDate, zonedToday } from "@/lib/date-time"
import { emptyToNull, NONE_VALUE, nullifyNoneValue } from "@/lib/schemas/none-value"

export const NOTES_MAX_LENGTH = 200

export const POSTGRES_INT_MAX = 2147483647

// Refus du domaine : « aujourd'hui » se lit sur l'horloge du serveur, aucun schéma ne le contrôle.
export const PAID_IN_FUTURE_MESSAGE =
  "Le paiement ne peut pas être futur : saisissez sa date réelle ou videz le champ"

// Un mois compte 31 jours au plus.
export const MAX_WORKED_DAYS = 31

// Les jours se comptent par demi-journée.
export const isHalfDay = (days: number) => Number.isInteger(days * 2)

// Ni retour à la ligne ni autre caractère de contrôle.
export const isSingleLine = (text: string) => !/\p{Cc}/u.test(text)

// Un texte collé sur plusieurs lignes se ramène à une, avant d'être mesuré.
export const toSingleLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, " ").trim()

export const optionalTextField = z.string().trim().transform(emptyToNull)

// Un rattachement facultatif : la sentinelle du sélecteur et le champ vide valent « aucun ».
export const optionalId = <TSchema extends z.ZodType<string, string>>(idSchema: TSchema) =>
  z
    .string()
    .trim()
    .transform((value) => nullifyNoneValue(value, NONE_VALUE))
    .pipe(idSchema.nullable())

// Le formulaire envoie un retour à la ligne en CRLF.
const lfTextSchema = z.string().transform((value) => value.replaceAll("\r\n", "\n"))

export const optionalMultilineTextField = lfTextSchema.pipe(optionalTextField)

// `maxlength` compte un retour à la ligne pour un : ramené à LF avant de mesurer.
export const notesField = lfTextSchema
  .pipe(
    z
      .string()
      .trim()
      .max(NOTES_MAX_LENGTH, `Les notes tiennent en ${NOTES_MAX_LENGTH} caractères au plus`),
  )
  .transform(emptyToNull)

// `z.coerce.date` reporterait un 31 février au 3 mars.
export const requiredDateField = z.iso.date({ error: "Date invalide" }).transform(isoDayToDate)

// L'horloge se lit à chaque validation, pas au chargement du module.
export const pastDayField = (futureMessage: string) =>
  requiredDateField.refine((on) => on <= zonedToday(new Date()), { error: futureMessage })

export const optionalDateField = z.preprocess(
  (value) => (value === "" ? null : value),
  requiredDateField.nullable(),
)

// Date jamais nulle, par défaut aujourd'hui côté domaine : le champ vide du formulaire vaut « absente ».
export const optionalDayField = z.preprocess(
  (value) => (value === "" ? undefined : value),
  requiredDateField.optional(),
)

// Jours par demi-journée, `minimum` compris (0 : un mois sans jour travaillé, 0,5 : au moins une demi-journée).
export function requiredHalfDaysField(
  requiredMessage: string,
  halfDayMessage: string,
  minimum: number,
) {
  return z
    .string()
    .trim()
    .min(1, requiredMessage)
    .pipe(z.coerce.number<string>())
    .refine((value) => value >= minimum && isHalfDay(value), { error: halfDayMessage })
}

// Les jours d'un mois : par demi-journée, de zéro à ce qu'un mois compte.
export function monthDaysField(requiredMessage: string, halfDayMessage: string) {
  return requiredHalfDaysField(requiredMessage, halfDayMessage, 0).refine(
    (days) => days <= MAX_WORKED_DAYS,
    { error: `Un mois compte ${MAX_WORKED_DAYS} jours au plus` },
  )
}

// Vide pour effacer (`null`), sinon un décimal simple en demi-journées : `Number` accepterait « 0x10 » ou « 1e2 ».
export function optionalHalfDaysField(halfDayMessage: string) {
  return z
    .string()
    .trim()
    .refine((value) => value === "" || (/^\d+(\.\d+)?$/.test(value) && isHalfDay(Number(value))), {
      error: halfDayMessage,
    })
    .transform((value) => (value === "" ? null : Number(value)))
}

export function optionalInt(min: number, max: number, message: string) {
  return z
    .string()
    .trim()
    .refine(
      (value) =>
        value === "" || (/^\d+$/.test(value) && Number(value) >= min && Number(value) <= max),
      { error: message },
    )
    .transform((value) => (value === "" ? null : Number(value)))
}

const DAILY_RATE_MESSAGE = "Le TJM est un montant en euros entiers, d'au moins 1 €"

export const dailyRateField = z
  .string()
  .trim()
  .regex(/^\d+$/, { error: DAILY_RATE_MESSAGE })
  .transform(Number)
  .refine((rate) => rate > 0 && rate <= POSTGRES_INT_MAX, { error: DAILY_RATE_MESSAGE })

// Décimal simple à virgule ou point : `Number` accepterait « 0x10 » ou « 1e2 ».
function decimalField(pattern: RegExp, message: string) {
  return z
    .string()
    .trim()
    .regex(pattern, { error: message })
    .transform((value) => Number(value.replace(",", ".")))
}

export function twoDecimalsField(message: string) {
  return decimalField(/^\d+([.,]\d{1,2})?$/, message)
}

export function percentBasisPointsField(message: string) {
  return twoDecimalsField(message)
    .transform((percent) => Math.round(percent * 100))
    .refine((basisPoints) => basisPoints <= 10_000, { error: message })
}

export function optionalPercentBasisPointsField(message: string) {
  return optionalTextField.pipe(percentBasisPointsField(message).nullable())
}

export function optionalEuroCentsField(message: string, minimumCents = 1) {
  return optionalTextField.pipe(
    twoDecimalsField(message)
      .transform((euros) => Math.round(euros * 100))
      .refine((cents) => cents >= minimumCents && cents <= POSTGRES_INT_MAX, { error: message })
      .nullable(),
  )
}

// Un retrait se saisit avec le signe moins, celui du clavier ou le « − » que l'app affiche. Vide : non saisi.
export function optionalSignedEuroCentsField(message: string) {
  const typed = z.string().transform((value) => value.replace("\u2212", "-"))

  return typed.pipe(optionalTextField).pipe(
    decimalField(/^-?\d+([.,]\d{1,2})?$/, message)
      .transform((euros) => Math.round(euros * 100))
      .refine((cents) => Math.abs(cents) <= POSTGRES_INT_MAX, { error: message })
      .nullable(),
  )
}

export function requiredEuroCentsField(message: string, minimumCents?: number) {
  return optionalEuroCentsField(message, minimumCents).pipe(z.number({ error: message }))
}

export const AMOUNT_MESSAGE = "Saisissez un montant en euros, zéro compris"

export const amountField = requiredEuroCentsField(AMOUNT_MESSAGE, 0)

export const amountOrZeroField = optionalEuroCentsField(AMOUNT_MESSAGE, 0).transform(
  (cents) => cents ?? 0,
)

export const MONTH_DAY_MESSAGE = "Saisissez un jour entre 1 et 31"

export const monthDayField = optionalInt(1, 31, MONTH_DAY_MESSAGE)

const typedAmountSchema = optionalEuroCentsField("Montant invalide", 0)
const typedSignedAmountSchema = optionalSignedEuroCentsField("Montant invalide")

// Pendant la saisie, la lecture du serveur : un montant illisible n'en est pas un.
export const typedEuroCents = (value: string): number | null =>
  typedAmountSchema.safeParse(value).data ?? null

export const typedSignedEuroCents = (value: string): number | null =>
  typedSignedAmountSchema.safeParse(value).data ?? null

// Le serveur lit un pourcentage et des euros, la base garde des points de base et des centimes.
export const hundredths = (value: number | null): string =>
  value === null ? "" : String(value / 100)

// Un champ signé se saisit en texte : il se relit à la française, les centimes seulement s'il y en a.
export function editableEuros(cents: number | null): string {
  if (cents === null) return ""
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace(".", ",")
}
