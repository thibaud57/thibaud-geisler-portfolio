import type { Route } from "next"
import { z } from "zod"

import {
  ADMIN_FORECAST_PATH,
  bankAccountDetailHref,
  expenseDetailHref,
  loanDetailHref,
  placementDetailHref,
} from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import {
  bankAccountIdSchema,
  expenseIdSchema,
  loanIdSchema,
  placementIdSchema,
  type PlacementId,
} from "@/lib/ids"
import { isOneOf } from "@/lib/is-one-of"

// Les fiches qui n'ont pas de vue détail : elles s'ouvrent sur celle de leur prêt ou de leur placement.
const FINANCE_CHILD_ENTITIES = [
  "loan-phase",
  "loan-balance",
  "loan-document",
  "placement-statement",
] as const

export type FinanceChildEntity = (typeof FINANCE_CHILD_ENTITIES)[number]

// Les entités du domaine `finances` qu'un agent écrit : celles dont le fil de l'admin ouvre la fiche.
export const FINANCE_ENTITIES = [
  "expense",
  "loan",
  "placement",
  "bank-account",
  "forecast-scenario",
  ...FINANCE_CHILD_ENTITIES,
] as const

export type FinanceEntity = (typeof FINANCE_ENTITIES)[number]

export function isFinanceEntity(value: string): value is FinanceEntity {
  return isOneOf(FINANCE_ENTITIES, value)
}

export function isFinanceChildEntity(value: string): value is FinanceChildEntity {
  return isOneOf(FINANCE_CHILD_ENTITIES, value)
}

// Une ligne adossée à un placement se lit dans son écran et se modifie dans Investissement.
export const placementLink = ({
  id,
  name,
}: {
  readonly id: PlacementId
  readonly name: string
}) => ({
  label: `Ouvrir ${name} dans Investissement`,
  href: placementDetailHref(id),
})

// Les identifiants sont des uuid : tout autre texte est refusé avant la lecture.
export const financeRecordIdSchema = z.uuid()

// Le cast reste : typedRoutes refuse un segment dynamique qui pourrait contenir « / » ou « ? ».
function financeRecordPath(entity: FinanceChildEntity, id: string): Route {
  return `/admin/finances/fiche/${entity}/${id}` as Route
}

// L'identifiant vient d'un agent : hors de la forme attendue, aucun lien plutôt qu'une adresse forgée.
export function financeRecordHref(entity: FinanceEntity, id: string): Route | null {
  if (!financeRecordIdSchema.safeParse(id).success) return null

  switch (entity) {
    case "expense":
      return expenseDetailHref(expenseIdSchema.parse(id))
    case "loan":
      return loanDetailHref(loanIdSchema.parse(id))
    case "placement":
      return placementDetailHref(placementIdSchema.parse(id))
    case "bank-account":
      return bankAccountDetailHref(bankAccountIdSchema.parse(id))
    case "forecast-scenario":
      return ADMIN_FORECAST_PATH
    case "loan-phase":
    case "loan-balance":
    case "loan-document":
    case "placement-statement":
      return financeRecordPath(entity, id)
    default:
      return assertNever(entity)
  }
}
