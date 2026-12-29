import { z } from "zod"

// Les refus d'un schéma, champ par champ, tels qu'un formulaire les reçoit.
export function errorsOf(schema: z.ZodType, input: object) {
  const result = schema.safeParse(input)
  return result.success ? {} : z.flattenError(result.error).fieldErrors
}
