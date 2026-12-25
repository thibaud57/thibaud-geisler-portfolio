import { VatDeclarationKind } from "@/generated/prisma/browser"
import { assertNever } from "@/lib/assert-never"
import { toMonthValue } from "@/lib/crm/opportunities"
import { dateColumnIsoDay, isoDayToDate } from "@/lib/date-time"
import { vatPeriodSchema } from "@/lib/schemas/vat-declaration"

import type { VatPeriodKey } from "./declarations"

// Une période n'a pas toujours de fiche, donc pas d'uuid : sa clé l'identifie, en ligne de table comme dans `?detail=`.
export type PeriodId =
  | { readonly kind: "urssaf"; readonly month: Date }
  | {
      readonly kind: "vat"
      readonly declarationKind: VatDeclarationKind
      readonly periodStart: Date
    }

const ISO_MONTH = String.raw`\d{4}-(?:0[1-9]|1[0-2])`
const ISO_DAY = String.raw`${ISO_MONTH}-(?:0[1-9]|[12]\d|3[01])`
const VAT_KINDS = Object.values(VatDeclarationKind).join("|")

// Expression fermée et ancrée : `?detail=` part vers l'assistant, aucun texte libre ne doit passer.
export const PERIOD_ID_PATTERN = new RegExp(
  `^(?:urssaf:(${ISO_MONTH})|vat:(${VAT_KINDS}):(${ISO_DAY}))$`,
)

export type PeriodKey = `urssaf:${string}` | `vat:${VatDeclarationKind}:${string}`

export function formatPeriodId(id: PeriodId): PeriodKey {
  switch (id.kind) {
    case "urssaf":
      return `urssaf:${toMonthValue(id.month)}`
    case "vat":
      return `vat:${id.declarationKind}:${dateColumnIsoDay(id.periodStart)}`
    default:
      return assertNever(id)
  }
}

export const vatPeriodKey = ({
  kind,
  periodStart,
}: Pick<VatPeriodKey, "kind" | "periodStart">): PeriodKey =>
  formatPeriodId({ kind: "vat", declarationKind: kind, periodStart })

export function parsePeriodId(raw: string): PeriodId | null {
  const match = PERIOD_ID_PATTERN.exec(raw)
  if (match === null) return null
  const [, month, declarationKind, periodStart] = match
  if (month !== undefined) return { kind: "urssaf", month: isoDayToDate(`${month}-01`) }
  // Le motif laisse passer un 31 février, que le schéma d'une période de TVA refuse.
  const vat = vatPeriodSchema.safeParse({ kind: declarationKind, periodStart })
  return vat.success
    ? { kind: "vat", declarationKind: vat.data.kind, periodStart: vat.data.periodStart }
    : null
}
