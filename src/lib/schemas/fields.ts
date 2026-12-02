import { z } from "zod"

import { isoDayToDate } from "@/lib/date-time"
import { emptyToNull } from "@/lib/schemas/none-value"

export const NOTES_MAX_LENGTH = 200

export const optionalTextField = z.string().trim().transform(emptyToNull)

// Marqueurs courts, même règle et même message partout. Un formulaire envoie un retour à la ligne en
// CRLF, que le `maxlength` du champ compte pour un caractère : ramené à LF avant de mesurer.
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
export const optionalDateField = z.preprocess(
  (value) => (value === "" ? null : value),
  z.iso.date({ error: "Date invalide" }).transform(isoDayToDate).nullable(),
)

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
