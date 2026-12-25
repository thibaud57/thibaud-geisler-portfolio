import { formatEuroCents, formatEuros, formatWholeEuros } from "@/lib/currency"
import type { UrssafDeclarationId, VatDeclarationId } from "@/lib/ids"
import { sum, sumOrNull } from "@/lib/sum"
import { countOf } from "@/lib/text"
import type {
  AdminUrssafPeriod,
  AdminVatPeriod,
  DeclarationRecord,
} from "@/server/queries/comptabilite"

import {
  declarationRowStatus,
  deductibleVatCents,
  vatPayableCents,
  type DeclarationRowStatus,
} from "./declarations"
import { formatPeriodId, type PeriodKey } from "./period-ids"

// Ce que les périodes des deux vues ont en commun.
export interface DeclarationRow {
  readonly rowStatus: DeclarationRowStatus
  readonly dueOn: Date | null
  readonly invoices: AdminUrssafPeriod["invoices"]
  readonly record: DeclarationRecord<UrssafDeclarationId | VatDeclarationId> | null
}

// `id` : la clé de la période, qui n'a pas toujours de fiche (`period-ids.ts`).
interface RowFields {
  readonly id: PeriodKey
  readonly rowStatus: DeclarationRowStatus
}

export type UrssafRow = AdminUrssafPeriod & RowFields
export type VatRow = AdminVatPeriod & RowFields

export const urssafRows = (periods: readonly AdminUrssafPeriod[], today: Date): UrssafRow[] =>
  periods.map((period) => ({
    ...period,
    id: formatPeriodId({ kind: "urssaf", month: period.month }),
    rowStatus: declarationRowStatus(period, today),
  }))

export const vatRows = (periods: readonly AdminVatPeriod[], today: Date): VatRow[] =>
  periods.map((period) => ({
    ...period,
    id: formatPeriodId({
      kind: "vat",
      declarationKind: period.kind,
      periodStart: period.periodStart,
    }),
    rowStatus: declarationRowStatus(period, today),
  }))

// Ce que devient la ligne effacée : déduite elle reste (une TVA y perd aussi sa déductible), hors régime ou mois URSSAF sans encaissement elle disparaît, un acompte quitte sa CA12.
export type DeclarationClearKind = "derived" | "derived_vat" | "deposit" | "stored" | "empty_month"

// Le mois le plus ancien sans facture ne tient que par sa fiche : sans elle, `urssafMonths` part d'un mois plus tard.
export function urssafClearKind(
  period: Pick<AdminUrssafPeriod, "month" | "invoices">,
  periods: readonly Pick<AdminUrssafPeriod, "month">[],
): "derived" | "empty_month" {
  const oldest = periods.every(({ month }) => month >= period.month)
  return oldest && period.invoices.length === 0 ? "empty_month" : "derived"
}

export const urssafYear = ({ month }: Pick<AdminUrssafPeriod, "month">): number =>
  month.getUTCFullYear()

export const contributionsEurosOf = ({
  contributions,
}: Pick<AdminUrssafPeriod, "contributions">): number | null =>
  contributions.kind === "computed" ? contributions.euros : null

// Un montant figé à la déclaration ne suit pas le taux d'aujourd'hui : « Taux manquant » demande les deux absents.
export function contributionsDisplayOf({
  contributions,
  appliedRate,
}: Pick<AdminUrssafPeriod, "contributions" | "appliedRate">) {
  const known = contributions.kind === "computed"
  if (appliedRate === null) return known ? "amount_only" : "missing_rate"
  return known ? "with_rate" : "absent"
}

type UrssafFigures = Pick<AdminUrssafPeriod, "revenueEuros" | "contributions">

export function urssafTotals(periods: readonly UrssafFigures[]) {
  return {
    revenueEuros: sum(periods.map(({ revenueEuros }) => revenueEuros)),
    contributionsEuros: sumOrNull(periods.flatMap((period) => contributionsEurosOf(period) ?? [])),
  }
}

export function urssafGroupMeta(periods: readonly UrssafFigures[]): string {
  const { revenueEuros, contributionsEuros } = urssafTotals(periods)
  return [
    countOf(periods.length, "période"),
    `${formatEuros(revenueEuros)} de CA`,
    ...(contributionsEuros === null ? [] : [`${formatEuros(contributionsEuros)} de cotisations`]),
  ].join(" · ")
}

export const vatYear = ({ periodStart }: Pick<AdminVatPeriod, "periodStart">): number =>
  periodStart.getUTCFullYear()

// Un acompte 3514 ne porte que son montant : ni base, ni TVA, ni factures.
export const isDeposit = ({ kind }: Pick<AdminVatPeriod, "kind">): boolean =>
  kind === "ACOMPTE_3514"

export function vatClearKind(
  period: Pick<AdminVatPeriod, "kind" | "derived">,
): DeclarationClearKind {
  if (isDeposit(period)) return "deposit"
  return period.derived ? "derived_vat" : "stored"
}

type VatFigures = Pick<
  AdminVatPeriod,
  "kind" | "baseCents" | "collectedCents" | "deductibleCents" | "payableCents"
>

// L'à reverser d'un acompte s'ajoute au total, sa CA12 l'ayant déduit.
export function vatTotals(periods: readonly VatFigures[]) {
  const returns = periods.filter((period) => !isDeposit(period))
  return {
    baseCents: sumOrNull(returns.map(({ baseCents }) => baseCents)),
    collectedCents: sumOrNull(returns.map(({ collectedCents }) => collectedCents)),
    deductibleCents: sumOrNull(returns.flatMap(({ deductibleCents }) => deductibleCents ?? [])),
    payableCents: sum(periods.map(({ payableCents }) => payableCents)),
  }
}

export function vatGroupMeta(periods: readonly VatFigures[]): string {
  const { payableCents } = vatTotals(periods)
  return `${countOf(periods.length, "déclaration")} · ${formatEuroCents(payableCents)} à reverser`
}

// Cellule vide (`null`) à 0, sauf déclarée à 0 quand les achats en donnent une aujourd'hui : l'écart se signale.
export function selfAssessedFigure({
  selfAssessedCents,
  drift,
}: Pick<AdminVatPeriod, "selfAssessedCents" | "drift">) {
  const currentCents = drift?.currentSelfAssessedCents
  if (selfAssessedCents === 0 && !currentCents) return null
  return { declaredCents: selfAssessedCents, currentCents }
}

// Sans achat ni saisie, elle est absente ; à zéro, elle vaut 0. L'écart ne vient que des achats.
export function deductibleFigure({
  deductibleCents,
  otherDeductibleCents,
  drift,
}: Pick<AdminVatPeriod, "deductibleCents" | "otherDeductibleCents" | "drift">) {
  if (deductibleCents === null) return null
  const currentCents = drift
    ? deductibleVatCents(drift.currentPurchaseVatCents, otherDeductibleCents)
    : undefined
  return { declaredCents: deductibleCents, currentCents }
}

// La base reste tue quand les achats ne donnent plus l'autoliquidée déclarée.
export function selfAssessedText({
  selfAssessedCents,
  selfAssessedBaseCents,
}: Pick<AdminVatPeriod, "selfAssessedCents" | "selfAssessedBaseCents">): string {
  const amount = formatWholeEuros(selfAssessedCents)
  return selfAssessedBaseCents === 0
    ? amount
    : `${amount} (base ${formatWholeEuros(selfAssessedBaseCents)})`
}

// Le formulaire officiel sépare le matériel durable et le rattrapage du reste : la vue détail les nomme sous le total.
export function deductibleParts({
  deductibleCents,
  equipmentCents,
  lateCents,
}: Pick<AdminVatPeriod, "deductibleCents" | "equipmentCents" | "lateCents">): string | null {
  if (deductibleCents === null) return null
  const total = formatWholeEuros(deductibleCents)
  const parts = [
    ...(equipmentCents > 0 ? [`${formatWholeEuros(equipmentCents)} de matériel`] : []),
    ...(lateCents > 0 ? [`${formatWholeEuros(lateCents)} de rattrapage`] : []),
  ]
  return parts.length === 0 ? total : `${total} (dont ${parts.join(", ")})`
}

// Saisie en cours : virgule ou point comme au serveur, vide ou illisible vaut 0.
export function typedPayableCents(
  otherDeductible: string,
  {
    collectedCents,
    selfAssessedCents,
    purchaseVatCents,
    depositsImputedCents,
  }: Pick<
    AdminVatPeriod,
    "collectedCents" | "selfAssessedCents" | "purchaseVatCents" | "depositsImputedCents"
  >,
): number {
  const euros = Number(otherDeductible.replace(",", "."))
  const otherDeductibleCents = Number.isNaN(euros) ? 0 : Math.round(euros * 100)
  return vatPayableCents({
    collectedCents,
    selfAssessedCents,
    deductibleCents: deductibleVatCents(purchaseVatCents, otherDeductibleCents),
    depositsImputedCents,
  })
}

// Montants de l'infobulle d'écart, au format de la vue ; arrondis à l'identique, ils repassent au centime.
export function vatDrift(
  declaredCents: number,
  currentCents: number | undefined,
  format: (cents: number) => string,
) {
  if (currentCents === undefined || currentCents === declaredCents) return null
  const declared = format(declaredCents)
  const current = format(currentCents)
  return declared === current
    ? { declared: formatEuroCents(declaredCents), current: formatEuroCents(currentCents) }
    : { declared, current }
}
