import "server-only"

import { entityTable } from "@/server/mcp/entity-definition"

import { accountingRateEntity } from "./entities/accounting-rate"
import { invoiceEntity } from "./entities/invoice"
import { purchaseEntity } from "./entities/purchase"
import { urssafDeclarationEntity } from "./entities/urssaf-declaration"
import { vatDeclarationEntity } from "./entities/vat-declaration"

export const COMPTABILITE_ENTITY_BY_NAME = entityTable({
  invoice: invoiceEntity,
  purchase: purchaseEntity,
  "accounting-rate": accountingRateEntity,
  "urssaf-declaration": urssafDeclarationEntity,
  "vat-declaration": vatDeclarationEntity,
})

export type ComptabiliteEntity = keyof typeof COMPTABILITE_ENTITY_BY_NAME

export const COMPTABILITE_ENTITIES = Object.values(COMPTABILITE_ENTITY_BY_NAME)

export const COMPTABILITE_ENTITY_NAMES = COMPTABILITE_ENTITIES.map((entry) => entry.entity)
