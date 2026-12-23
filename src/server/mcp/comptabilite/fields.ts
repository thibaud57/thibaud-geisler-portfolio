import { z } from "zod"

import {
  optionalEuroCentsField,
  percentBasisPointsField,
  twoDecimalsField,
} from "@/lib/schemas/fields"

// Un agent écrit les unités d'un humain : le nombre JSON repasse en texte par les conversions des formulaires, qui comptent les décimales et arrondissent au centime.

const PERCENT_MESSAGE =
  "A rate is a percentage from 0 to 100 with two decimals at most (20 for 20 %), not basis points."
const EUROS_MESSAGE =
  "An amount is a positive number of euros with two decimals at most (5000.5), not cents."
const DEDUCTIBLE_MESSAGE =
  "A deductible VAT is zero or a positive number of euros with two decimals at most, not cents."
const QUANTITY_MESSAGE = "A quantity is a positive number with two decimals at most."

// En points de base.
export const percentField = z
  .number()
  .min(0, PERCENT_MESSAGE)
  .max(100, PERCENT_MESSAGE)
  .transform(String)
  .pipe(percentBasisPointsField(PERCENT_MESSAGE))

// En centimes.
export const eurosField = z
  .number()
  .positive(EUROS_MESSAGE)
  .transform(String)
  .pipe(optionalEuroCentsField(EUROS_MESSAGE))

// En centimes, 0 permis.
export const deductibleEurosField = z
  .number()
  .min(0, DEDUCTIBLE_MESSAGE)
  .transform(String)
  .pipe(optionalEuroCentsField(DEDUCTIBLE_MESSAGE, 0))

export const quantityField = z
  .number()
  .positive(QUANTITY_MESSAGE)
  .transform(String)
  .pipe(twoDecimalsField(QUANTITY_MESSAGE))
