import { z } from "zod"

import { isoDayToDate } from "@/lib/date-time"
import { emptyToNull } from "@/lib/schemas/none-value"

export const NOTES_MAX_LENGTH = 200

export const optionalTextField = z.string().trim().transform(emptyToNull)

// Le formulaire envoie un retour à la ligne en CRLF, que `maxlength` compte pour un : ramené à LF avant de mesurer.
export const notesField = z
  .string()
  .transform((value) => value.replaceAll("\r\n", "\n"))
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
    .refine((value) => value >= minimum && Number.isInteger(value * 2), { error: halfDayMessage })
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
