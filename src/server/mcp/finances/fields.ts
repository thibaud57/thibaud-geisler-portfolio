import { z } from "zod"

import { zonedToday } from "@/lib/date-time"
import {
  NOTES_MAX_LENGTH,
  optionalSignedEuroCentsField,
  POSTGRES_INT_MAX,
} from "@/lib/schemas/fields"
import {
  percentField,
  requiredEurosField,
  zeroOrMoreEurosField,
} from "@/server/mcp/comptabilite/fields"
import { notes } from "@/server/mcp/crm/fields"
import { dateColumnDay } from "@/server/mcp/day-fields"

// Un agent écrit les unités d'un humain, converties en centimes et en points de base avant le domaine.

const SIGNED_EUROS_MESSAGE =
  "An amount is a number of euros with two decimals at most (-120.5), not cents."
const UNSIGNED_EUROS_MESSAGE =
  "An amount is zero or a positive number of euros with two decimals at most (980.5), not cents."
const SHARE_MESSAGE = "A target share is a whole percentage from 1 to 100."
const CHARGE_DAY_MESSAGE = "A day of the month goes from 1 to 31."
const DAILY_RATE_MESSAGE = "A daily rate is a positive whole number of euros (650), not cents."

// Strictement positif, en centimes.
export const eurosField = (description: string) => requiredEurosField.describe(description)

// En centimes, zéro permis.
export const unsignedEurosField = (description: string) =>
  zeroOrMoreEurosField(UNSIGNED_EUROS_MESSAGE).pipe(z.number()).describe(description)

// En centimes, négatif et zéro permis.
export const signedEurosField = (description: string) =>
  z
    .number()
    .transform(String)
    .pipe(optionalSignedEuroCentsField(SIGNED_EUROS_MESSAGE))
    .pipe(z.number())
    .describe(description)

// En points de base.
export const loanRateField = percentField.describe(
  "Annual rate in percent with two decimals at most (3.45 for 3.45 %), not basis points.",
)

export const shareField = z
  .number()
  .int(SHARE_MESSAGE)
  .min(1, SHARE_MESSAGE)
  .max(100, SHARE_MESSAGE)
  .describe("Target share in percent, a whole number from 1 to 100.")

export const pastDayField = (description: string) =>
  dateColumnDay({ example: "2027-03-10", description }).refine(
    // L'horloge se lit à chaque validation, pas au chargement du module.
    (day) => day <= zonedToday(new Date()),
    { error: "This day cannot be in the future." },
  )

export const chargeDayField = z
  .number()
  .int(CHARGE_DAY_MESSAGE)
  .min(1, CHARGE_DAY_MESSAGE)
  .max(31, CHARGE_DAY_MESSAGE)
  .describe("Day of the month of the charge, 1 to 31.")

export const dailyRateField = z
  .number()
  .int(DAILY_RATE_MESSAGE)
  .min(1, DAILY_RATE_MESSAGE)
  .max(POSTGRES_INT_MAX, DAILY_RATE_MESSAGE)
  .describe("Daily rate in whole euros (650), not cents.")

export const financeNotes = notes().describe(
  `Short markers, at most ${NOTES_MAX_LENGTH} characters, never a login, a code or a full account or contract number. null clears them.`,
)
