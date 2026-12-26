import { z } from "zod"

import { MICRO_CEILING_MAX_EUROS, microCeilingField } from "@/lib/schemas/accounting-rate"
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
  "The other deductible VAT is zero or a positive number of euros with two decimals at most, not cents."
const PURCHASE_VAT_MESSAGE =
  "The VAT of a purchase is zero or a positive number of euros with two decimals at most, not cents."
const QUANTITY_MESSAGE = "A quantity is a positive number with two decimals at most."
const MICRO_CEILING_MESSAGE =
  "The micro ceiling is a positive whole number of euros (83600), without cents."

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

// En centimes, pour un montant que rien ne peut effacer.
export const requiredEurosField = eurosField.pipe(z.number())

// En centimes, 0 permis.
export const zeroOrMoreEurosField = (message: string) =>
  z.number().min(0, message).transform(String).pipe(optionalEuroCentsField(message, 0))

export const deductibleEurosField = zeroOrMoreEurosField(DEDUCTIBLE_MESSAGE)

export const purchaseVatField = zeroOrMoreEurosField(PURCHASE_VAT_MESSAGE)

export const quantityField = z
  .number()
  .positive(QUANTITY_MESSAGE)
  .transform(String)
  .pipe(twoDecimalsField(QUANTITY_MESSAGE))

export const microCeilingEurosField = z
  .number()
  .int(MICRO_CEILING_MESSAGE)
  .positive(MICRO_CEILING_MESSAGE)
  .max(MICRO_CEILING_MAX_EUROS, MICRO_CEILING_MESSAGE)
  .transform(String)
  .pipe(microCeilingField)
