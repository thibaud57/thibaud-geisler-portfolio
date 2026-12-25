import type { Route } from "next"
import { z } from "zod"

import { detailHref } from "@/lib/admin/detail-links"
import {
  ADMIN_ACCOUNTING_RATES_PATH,
  ADMIN_DECLARATIONS_URSSAF_PATH,
  ADMIN_DECLARATIONS_VAT_PATH,
  invoiceDetailHref,
  purchaseDetailHref,
} from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import { invoiceIdSchema, purchaseIdSchema } from "@/lib/ids"
import { isOneOf } from "@/lib/is-one-of"

import { parsePeriodId } from "./period-ids"

// Les entités du domaine `comptabilite` qu'un agent écrit : celles dont le fil de l'admin ouvre la fiche.
export const ACCOUNTING_ENTITIES = [
  "invoice",
  "purchase",
  "accounting-rate",
  "urssaf-declaration",
  "vat-declaration",
] as const

type AccountingEntity = (typeof ACCOUNTING_ENTITIES)[number]

export function isAccountingEntity(value: string): value is AccountingEntity {
  return isOneOf(ACCOUNTING_ENTITIES, value)
}

// L'identifiant vient d'un agent : hors de la forme attendue, aucun lien plutôt qu'une adresse forgée.
export function accountingRecordHref(entity: AccountingEntity, id: string): Route | null {
  switch (entity) {
    case "invoice": {
      const invoiceId = z.uuid().pipe(invoiceIdSchema).safeParse(id)
      return invoiceId.success ? invoiceDetailHref(invoiceId.data) : null
    }
    case "purchase": {
      const purchaseId = z.uuid().pipe(purchaseIdSchema).safeParse(id)
      return purchaseId.success ? purchaseDetailHref(purchaseId.data) : null
    }
    case "urssaf-declaration":
      return parsePeriodId(id)?.kind === "urssaf"
        ? detailHref(ADMIN_DECLARATIONS_URSSAF_PATH, id)
        : null
    case "vat-declaration":
      return parsePeriodId(id)?.kind === "vat" ? detailHref(ADMIN_DECLARATIONS_VAT_PATH, id) : null
    case "accounting-rate":
      return ADMIN_ACCOUNTING_RATES_PATH
    default:
      return assertNever(entity)
  }
}
