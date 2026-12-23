import { z } from "zod"

import { isoDayToDate } from "@/lib/date-time"
import { emptyToNull, NONE_VALUE, nullifyNoneValue } from "@/lib/schemas/none-value"

export const NOTES_MAX_LENGTH = 200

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
