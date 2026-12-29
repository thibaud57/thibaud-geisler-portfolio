import { z } from "zod"

import { MICRO_CEILING_MAX_EUROS, microCeilingField } from "@/lib/schemas/accounting-rate"
import { twoDecimalsField } from "@/lib/schemas/fields"
import { zeroOrMoreEurosField } from "@/server/mcp/money-fields"

const DEDUCTIBLE_MESSAGE =
  "The other deductible VAT is zero or a positive number of euros with two decimals at most, not cents."
const PURCHASE_VAT_MESSAGE =
  "The VAT of a purchase is zero or a positive number of euros with two decimals at most, not cents."
const QUANTITY_MESSAGE = "A quantity is a positive number with two decimals at most."
const MICRO_CEILING_MESSAGE =
  "The micro ceiling is a positive whole number of euros (83600), without cents."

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
