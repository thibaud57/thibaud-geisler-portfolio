import { CircleAlert, CircleCheck, CircleDashed, CircleMinus } from "lucide-react"

import type { Publisher, VatDeclarationKind, VatReturnFrequency } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { formatMonthYear, ofMonthYear } from "@/lib/date-time"
import type { IconComponent } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import { dayInPeriod, monthBounds } from "@/lib/missions/phases"
import { sum } from "@/lib/sum"
import { capitalize } from "@/lib/text"
import { tintedIcons } from "@/lib/tinted-icon"

import type { DatedRate } from "./accounting-rates"
import type { PurchaseVat } from "./purchase-periods"

// Tous les jours sont ceux des colonnes `@db.Date` : minuit UTC.

export type DeclarationStatus = "A_DECLARER" | "DECLAREE" | "PRELEVEE"

export const DECLARATION_STATUS_LABELS: Record<DeclarationStatus, string> = {
  A_DECLARER: "À déclarer",
  DECLAREE: "Déclarée",
  PRELEVEE: "Prélevée",
}

// « En retard » n'existe qu'à l'affichage : une déclaration à faire dont l'échéance est passée.
export type DeclarationRowStatus = DeclarationStatus | "EN_RETARD"

export const DECLARATION_ROW_STATUS_LABELS: Record<DeclarationRowStatus, string> = {
  ...DECLARATION_STATUS_LABELS,
  EN_RETARD: "En retard",
}

export const DECLARATION_STATUS_ICONS: Record<DeclarationRowStatus, IconComponent> = tintedIcons({
  A_DECLARER: [CircleDashed, "muted"],
  DECLAREE: [CircleMinus, "info"],
  PRELEVEE: [CircleCheck, "success"],
  EN_RETARD: [CircleAlert, "destructive"],
})

export const DECLARATION_FIELD_LABELS = {
  period: "Période",
  year: "Année",
  type: "Type",
  status: "Statut",
  invoices: "Factures liées",
  purchases: "Achats liés",
  revenue: "CA déclaré",
  contributionRate: "Taux de cotisations",
  contributions: "Cotisations",
  base: "Base HT",
  collected: "Collectée",
  selfAssessed: "Autoliquidée",
  deductible: "Déductible",
  otherDeductible: "Autre TVA déductible",
  depositsImputed: "Acomptes imputés",
  // Insécable : en tête de colonne, « À » resterait seul sur sa ligne.
  payable: "À\u00a0reverser",
  deposit: "Montant de l'acompte",
  dueOn: "Échéance",
  declaredOn: "Déclaration",
  debitedOn: "Prélèvement",
  file: "Justificatif",
  notes: "Notes",
} as const

export const VAT_DECLARATION_KIND_LABELS: Record<VatDeclarationKind, string> = {
  CA12: "CA12 annuelle",
  CA3_MENSUELLE: "CA3 mensuelle",
  CA3_TRIMESTRIELLE: "CA3 trimestrielle",
  ACOMPTE_3514: "Acompte 3514",
}

const quarterAndYear = (periodStart: Date) =>
  `T${periodStart.getUTCMonth() / 3 + 1} ${periodStart.getUTCFullYear()}`

// Nom d'une déclaration de TVA dans un texte suivi, par exemple la fiche à laquelle appartient un fichier.
export function vatDeclarationName({
  kind,
  periodStart,
}: Pick<VatPeriodKey, "kind" | "periodStart">): string {
  switch (kind) {
    case "CA12":
      return `Déclaration de TVA ${periodStart.getUTCFullYear()}`
    case "CA3_MENSUELLE":
      return `Déclaration de TVA ${formatMonthYear(periodStart)}`
    case "CA3_TRIMESTRIELLE":
      return `Déclaration de TVA ${quarterAndYear(periodStart)}`
    case "ACOMPTE_3514":
      return `Acompte de TVA ${formatMonthYear(periodStart)}`
    default:
      return assertNever(kind)
  }
}

// Nom court d'une période, là où il se lit seul.
export function vatPeriodLabel({ kind, periodStart }: VatPeriodKey): string {
  switch (kind) {
    case "CA12":
      return `Exercice ${periodStart.getUTCFullYear()}`
    case "CA3_MENSUELLE":
      return capitalize(formatMonthYear(periodStart))
    case "CA3_TRIMESTRIELLE":
      return quarterAndYear(periodStart)
    case "ACOMPTE_3514":
      return `Acompte ${formatMonthYear(periodStart)}`
    default:
      return assertNever(kind)
  }
}

// En tête d'une ligne et d'une vue détail, où le type s'écrit dessous : l'acompte n'y répète pas le sien.
export function vatPeriodTitle(period: VatPeriodKey): string {
  return period.kind === "ACOMPTE_3514"
    ? capitalize(formatMonthYear(period.periodStart))
    : vatPeriodLabel(period)
}

export function vatFormTitle({ kind, periodStart }: VatPeriodKey): string {
  switch (kind) {
    case "CA12":
      return `Modifier l'exercice ${periodStart.getUTCFullYear()}`
    case "CA3_MENSUELLE":
      return `Modifier ${formatMonthYear(periodStart)}`
    case "CA3_TRIMESTRIELLE":
      return `Modifier le ${quarterAndYear(periodStart)}`
    case "ACOMPTE_3514":
      return `Modifier l'acompte ${ofMonthYear(periodStart)}`
    default:
      return assertNever(kind)
  }
}

// Nom de l'action du crayon ; celle d'un acompte est aussi la description de son formulaire.
export function vatEditLabel({ kind, periodStart }: VatPeriodKey): string {
  const editReturn = "Modifier la déclaration de TVA"
  switch (kind) {
    case "CA12":
      return `${editReturn} de l'exercice ${periodStart.getUTCFullYear()}`
    case "CA3_MENSUELLE":
      return `${editReturn} ${ofMonthYear(periodStart)}`
    case "CA3_TRIMESTRIELLE":
      return `${editReturn} du ${quarterAndYear(periodStart)}`
    case "ACOMPTE_3514":
      return `Modifier l'acompte de TVA ${ofMonthYear(periodStart)}`
    default:
      return assertNever(kind)
  }
}

export function declarationStatus(
  record: { readonly declaredOn: Date | null; readonly debitedOn: Date | null } | null,
): DeclarationStatus {
  if (!record?.declaredOn) return "A_DECLARER"
  return record.debitedOn ? "PRELEVEE" : "DECLAREE"
}

export function declarationRowStatus(
  { status, dueOn }: { readonly status: DeclarationStatus; readonly dueOn: Date | null },
  today: Date,
): DeclarationRowStatus {
  return status === "A_DECLARER" && dueOn !== null && today > dueOn ? "EN_RETARD" : status
}

// Période de `months` mois civils commençant au premier du mois de `start`, décalée de `offset` mois.
function monthSpan(start: Date, offset: number, months: number) {
  const year = start.getUTCFullYear()
  const index = start.getUTCMonth() + offset
  return {
    periodStart: new Date(Date.UTC(year, index, 1)),
    periodEnd: new Date(Date.UTC(year, index + months, 0)),
  }
}

// Périodes successives depuis `start`, la dernière étant déjà terminée au jour `today`.
function endedSpans(start: Date, months: number, today: Date) {
  const elapsedMonths =
    (today.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    today.getUTCMonth() -
    start.getUTCMonth()
  const count = Math.max(0, Math.floor(elapsedMonths / months))
  return Array.from({ length: count }, (_, index) => monthSpan(start, index * months, months))
}

const latestFirst = (a: Date, b: Date) => b.getTime() - a.getTime()

const VAT_KINDS = keysOf(VAT_DECLARATION_KIND_LABELS)

// À début égal le type départage, la déclaration avant l'acompte.
const latestVatFirst = (a: VatPeriodKey, b: VatPeriodKey) =>
  latestFirst(a.periodStart, b.periodStart) || VAT_KINDS.indexOf(a.kind) - VAT_KINDS.indexOf(b.kind)

// Un mois sans encaissement se déclare aussi, à 0 €.
export function urssafMonths(
  paidMonths: readonly Date[],
  storedMonths: readonly Date[],
  today: Date,
): Date[] {
  const active = [...paidMonths, ...storedMonths].map((day) => day.getTime())
  if (active.length === 0) return []

  const { startDate: first } = monthBounds(new Date(Math.min(...active)))
  const months = [
    ...endedSpans(first, 1, today).map(({ periodStart }) => periodStart),
    ...storedMonths,
  ]
  return [...new Set(months.map((month) => month.getTime()))]
    .map((time) => new Date(time))
    .toSorted(latestFirst)
}

export function urssafDefaultDueOn(month: Date): Date {
  return monthSpan(month, 1, 1).periodEnd
}

export type Contributions =
  { readonly kind: "computed"; readonly euros: number } | { readonly kind: "rate_missing" }

export interface UrssafAmounts {
  readonly revenueEuros: number
  readonly contributions: Contributions
}

export function urssafAmounts(
  paidHtCents: readonly number[],
  rate: Pick<DatedRate, "contributionRateBp"> | null,
): UrssafAmounts {
  const revenueEuros = Math.round(sum(paidHtCents) / 100)
  return {
    revenueEuros,
    contributions:
      rate === null
        ? { kind: "rate_missing" }
        : { kind: "computed", euros: Math.round((revenueEuros * rate.contributionRateBp) / 10000) },
  }
}

export interface VatPeriodKey {
  readonly kind: VatDeclarationKind
  readonly periodStart: Date
  readonly periodEnd: Date
}

export type VatRegimeTimeline = Readonly<
  Pick<Publisher, "vatLiableSince" | "vatRegime" | "vatRegimeSince" | "vatReturnFrequency">
>

// Premier jour du régime en vigueur ; nul en franchise.
function regimeStart({ vatLiableSince, vatRegimeSince }: VatRegimeTimeline): Date | null {
  if (vatLiableSince === null) return null
  return vatRegimeSince === null ? vatLiableSince : latest(vatRegimeSince, vatLiableSince)
}

type DerivedKind = Exclude<VatDeclarationKind, "ACOMPTE_3514">

const PERIOD_MONTHS: Record<DerivedKind, number> = {
  CA3_MENSUELLE: 1,
  CA3_TRIMESTRIELLE: 3,
  CA12: 12,
}

const KIND_OF_FREQUENCY: Record<VatReturnFrequency, DerivedKind> = {
  MENSUELLE: "CA3_MENSUELLE",
  TRIMESTRIELLE: "CA3_TRIMESTRIELLE",
}

// Réel simplifié de TVA supprimé à cette date : l'administration passe d'office l'entreprise aux CA3, trimestrielles par défaut (https://entreprendre.service-public.gouv.fr/actualites/A19171).
const SIMPLIFIED_REGIME_END = new Date(Date.UTC(2027, 0, 1))

const earliest = (a: Date, b: Date) => (a < b ? a : b)
const latest = (a: Date, b: Date) => (a > b ? a : b)

// Trimestre et exercice civils : la période qui contient le jour se prend en entier, même à cheval sur le début du régime.
function periodContaining(day: Date, kind: DerivedKind): VatPeriodKey {
  const months = PERIOD_MONTHS[kind]
  return { kind, ...monthSpan(day, -(day.getUTCMonth() % months), months) }
}

function endedPeriods(start: Date, kind: DerivedKind, today: Date): VatPeriodKey[] {
  const { periodStart } = periodContaining(start, kind)
  return endedSpans(periodStart, PERIOD_MONTHS[kind], today).map((span) => ({ kind, ...span }))
}

interface RegimeSegment {
  readonly kind: DerivedKind
  readonly from: Date
  // Exclu ; `null` pour le segment sans fin.
  readonly until: Date | null
}

// Les types de déclaration successifs du régime : aucun en franchise ou sans périodicité.
function regimeSegments(regime: VatRegimeTimeline): readonly RegimeSegment[] {
  const start = regimeStart(regime)
  if (start === null) return []
  switch (regime.vatRegime) {
    case null:
      return []
    case "REEL_SIMPLIFIE":
      return [
        { kind: "CA12", from: start, until: SIMPLIFIED_REGIME_END },
        { kind: "CA3_TRIMESTRIELLE", from: latest(start, SIMPLIFIED_REGIME_END), until: null },
      ]
    case "REEL_NORMAL":
      return regime.vatReturnFrequency === null
        ? []
        : [{ kind: KIND_OF_FREQUENCY[regime.vatReturnFrequency], from: start, until: null }]
    default:
      return assertNever(regime.vatRegime)
  }
}

// La période en cours, que `vatPeriods` ne liste pas tant qu'elle n'est pas terminée.
export function vatPeriodAt(regime: VatRegimeTimeline, today: Date): VatPeriodKey | null {
  const segment = regimeSegments(regime).find(
    ({ from, until }) => today >= from && (until === null || today < until),
  )
  return segment ? periodContaining(today, segment.kind) : null
}

function derivedPeriods(regime: VatRegimeTimeline, today: Date): VatPeriodKey[] {
  return regimeSegments(regime).flatMap(({ kind, from, until }) =>
    endedPeriods(from, kind, until === null ? today : earliest(today, until)),
  )
}

export const isSameVatPeriod = (
  a: Pick<VatPeriodKey, "kind" | "periodStart">,
  b: Pick<VatPeriodKey, "kind" | "periodStart">,
): boolean => a.kind === b.kind && a.periodStart.getTime() === b.periodStart.getTime()

// Une fiche stockée hors du régime en vigueur (régime antérieur, acompte) reste listée.
export function vatPeriods(
  regime: VatRegimeTimeline,
  stored: readonly VatPeriodKey[],
  today: Date,
): { periods: VatPeriodKey[]; derived: VatPeriodKey[]; regimeIncomplete: boolean } {
  const derived = derivedPeriods(regime, today)
  const outside = stored.filter((record) => !derived.some((key) => isSameVatPeriod(key, record)))
  return {
    periods: [...derived, ...outside].toSorted(latestVatFirst),
    derived,
    regimeIncomplete:
      regimeStart(regime) !== null &&
      regime.vatRegime === "REEL_NORMAL" &&
      regime.vatReturnFrequency === null,
  }
}

export interface VatInvoiceLine {
  readonly paidOn: Date
  readonly vatRateBp: number | null
  readonly vatBaseCents: number | null
  readonly htCents: number
  readonly vatCents: number
}

export interface VatAmounts {
  readonly baseCents: number
  readonly collectedCents: number
  readonly selfAssessedCents: number
  // TVA récupérable des achats, à part de l'autre déductible saisie.
  readonly purchaseVatCents: number
  readonly deductibleCents: number
  readonly depositsImputedCents: number
  readonly payableCents: number
}

// Factures payées dans la période et soumises à TVA. Un acompte 3514 ne porte que son montant.
export function vatInvoicesOf<T extends Pick<VatInvoiceLine, "paidOn" | "vatRateBp">>(
  { kind, periodStart, periodEnd }: VatPeriodKey,
  invoices: readonly T[],
): T[] {
  if (kind === "ACOMPTE_3514") return []
  const period = { startDate: periodStart, endDate: periodEnd }
  return invoices.filter(
    (invoice) => invoice.vatRateBp !== null && dayInPeriod(invoice.paidOn, period),
  )
}

export const deductibleVatCents = (
  purchaseVatCents: number,
  otherDeductibleCents: number | null,
): number => purchaseVatCents + (otherDeductibleCents ?? 0)

// Signé : négatif, c'est un crédit de TVA.
export function vatPayableCents({
  collectedCents,
  selfAssessedCents,
  deductibleCents,
  depositsImputedCents,
}: Pick<
  VatAmounts,
  "collectedCents" | "selfAssessedCents" | "deductibleCents" | "depositsImputedCents"
>): number {
  return collectedCents + selfAssessedCents - deductibleCents - depositsImputedCents
}

// Un acompte 3514 ne reverse que son montant.
const periodPayableCents = (
  kind: VatDeclarationKind,
  depositCents: number,
  totals: Parameters<typeof vatPayableCents>[0],
): number => (kind === "ACOMPTE_3514" ? depositCents : vatPayableCents(totals))

export interface StoredVatPeriod extends VatPeriodKey {
  readonly depositCents: number | null
}

// Tous les acomptes de l'exercice s'imputent sur sa CA12, déclarés ou non.
export function exerciseDepositsCents(
  { kind, periodStart, periodEnd }: VatPeriodKey,
  stored: readonly StoredVatPeriod[],
): number[] {
  if (kind !== "CA12") return []
  const exercise = { startDate: periodStart, endDate: periodEnd }
  return stored.flatMap((record) =>
    record.kind === "ACOMPTE_3514" &&
    record.depositCents !== null &&
    dayInPeriod(record.periodStart, exercise)
      ? [record.depositCents]
      : [],
  )
}

export function vatAmounts(
  period: VatPeriodKey,
  invoices: readonly VatInvoiceLine[],
  record: {
    readonly otherDeductibleCents: number | null
    readonly depositCents: number | null
  } | null,
  imputedDepositsCents: readonly number[],
  purchaseVat: PurchaseVat,
): VatAmounts {
  const taxed = vatInvoicesOf(period, invoices)
  const totals = {
    collectedCents: sum(taxed.map((invoice) => invoice.vatCents)),
    selfAssessedCents: purchaseVat.selfAssessedCents,
    deductibleCents: deductibleVatCents(
      purchaseVat.recoverableCents,
      record?.otherDeductibleCents ?? null,
    ),
    depositsImputedCents: sum(imputedDepositsCents),
  }
  return {
    ...totals,
    baseCents: sum(taxed.map((invoice) => invoice.vatBaseCents ?? invoice.htCents)),
    purchaseVatCents: purchaseVat.recoverableCents,
    payableCents: periodPayableCents(period.kind, record?.depositCents ?? 0, totals),
  }
}

type CurrentAmounts = Partial<
  Pick<UrssafAmounts, "revenueEuros"> &
    Pick<VatAmounts, "baseCents" | "collectedCents" | "selfAssessedCents" | "purchaseVatCents">
>

type FrozenAmounts = { readonly [K in keyof CurrentAmounts]: number | null }

// Un montant jamais figé ne dérive pas : sa période n'est pas déclarée.
export function hasDrift(frozen: FrozenAmounts, current: CurrentAmounts): boolean {
  const differs = (declared: number | null | undefined, computed: number | undefined) =>
    declared !== null && declared !== undefined && declared !== computed
  return (
    differs(frozen.revenueEuros, current.revenueEuros) ||
    differs(frozen.baseCents, current.baseCents) ||
    differs(frozen.collectedCents, current.collectedCents) ||
    differs(frozen.selfAssessedCents, current.selfAssessedCents) ||
    differs(frozen.purchaseVatCents, current.purchaseVatCents)
  )
}

// Montants d'une période tels que ses factures et ses achats les donnent aujourd'hui.
export interface CurrentVatPeriod
  extends VatAmounts, Pick<PurchaseVat, "selfAssessedBaseCents" | "equipmentCents" | "lateCents"> {
  readonly purchases: readonly unknown[]
}

export type FrozenVatAmounts = Readonly<
  Record<"baseCents" | "collectedCents" | "selfAssessedCents" | "purchaseVatCents", number | null>
>

// Ce qu'une période affiche : ses montants figés à la déclaration, sinon les courants.
export function shownVatAmounts(
  kind: VatDeclarationKind,
  current: CurrentVatPeriod,
  frozen: FrozenVatAmounts,
  otherDeductibleCents: number | null,
) {
  // Une colonne jamais figée vaut le montant courant.
  const collectedCents = frozen.collectedCents ?? current.collectedCents
  const selfAssessedCents = frozen.selfAssessedCents ?? current.selfAssessedCents
  const purchaseVatCents = frozen.purchaseVatCents ?? current.purchaseVatCents
  const purchasesMoved =
    selfAssessedCents !== current.selfAssessedCents || purchaseVatCents !== current.purchaseVatCents
  const detailOf = (currentCents: number) => (purchasesMoved ? 0 : currentCents)
  // Nul sans achat ni saisie.
  const deductibleCents =
    current.purchases.length === 0 && purchaseVatCents === 0 && otherDeductibleCents === null
      ? null
      : deductibleVatCents(purchaseVatCents, otherDeductibleCents)
  return {
    baseCents: frozen.baseCents ?? current.baseCents,
    collectedCents,
    selfAssessedCents,
    // La base ne tient qu'à l'autoliquidée : l'écart d'un achat facturé ne la touche pas.
    selfAssessedBaseCents:
      selfAssessedCents === current.selfAssessedCents ? current.selfAssessedBaseCents : 0,
    purchaseVatCents,
    equipmentCents: detailOf(current.equipmentCents),
    lateCents: detailOf(current.lateCents),
    deductibleCents,
    // Suit les montants figés ; l'autre déductible et les acomptes restent ceux saisis.
    payableCents: periodPayableCents(kind, current.payableCents, {
      collectedCents,
      selfAssessedCents,
      deductibleCents: deductibleCents ?? 0,
      depositsImputedCents: current.depositsImputedCents,
    }),
    drift: hasDrift(frozen, current)
      ? {
          currentBaseCents: current.baseCents,
          currentCollectedCents: current.collectedCents,
          currentSelfAssessedCents: current.selfAssessedCents,
          currentPurchaseVatCents: current.purchaseVatCents,
        }
      : null,
  }
}
