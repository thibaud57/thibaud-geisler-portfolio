import { differenceInCalendarMonths } from "date-fns"
import {
  CalendarRange,
  CircleCheck,
  CircleDashed,
  CirclePause,
  Coins,
  Network,
  TrendingUp,
  Wallet,
} from "lucide-react"

import type {
  Placement,
  PlacementCategory,
  PlacementStatement,
  PlacementStatus,
} from "@/generated/prisma/client"
import { formatBasisPoints } from "@/lib/currency"
import { UTC } from "@/lib/date-time"
import { chargeDatesFrom } from "@/lib/finances/monthly-dates"
import type { IconComponent } from "@/lib/icons"
import type { PlacementStatementId } from "@/lib/ids"
import { sum } from "@/lib/sum"
import { typographicMinus } from "@/lib/text"
import { tintedIcons } from "@/lib/tinted-icon"

// Tous les jours sont ceux des colonnes `@db.Date` : minuit UTC.
export type StatementLine = Readonly<Pick<PlacementStatement, "on" | "valueCents" | "paidInCents">>

export interface PlacementLine extends Readonly<
  Pick<Placement, "category" | "status" | "targetShare" | "monthlyPaymentCents" | "paymentDay">
> {
  // Du plus récent au plus ancien.
  readonly statements: readonly StatementLine[]
}

export const PLACEMENT_CATEGORIES = [
  "ACTIONS",
  "OR",
  "CRYPTO",
  "EPARGNE",
  "RETRAITE",
] as const satisfies readonly PlacementCategory[]

export const PLACEMENT_CATEGORY_LABELS: Record<PlacementCategory, string> = {
  ACTIONS: "Actions",
  OR: "Or",
  CRYPTO: "Crypto",
  EPARGNE: "Épargne",
  RETRAITE: "Retraite",
}

export const PLACEMENT_CATEGORY_ICONS: Record<PlacementCategory, IconComponent> = {
  ACTIONS: TrendingUp,
  OR: Coins,
  CRYPTO: Network,
  EPARGNE: Wallet,
  RETRAITE: CalendarRange,
}

export const PLACEMENT_STATUS_LABELS: Record<PlacementStatus, string> = {
  EN_COURS: "En cours",
  EN_PAUSE: "En pause",
  CLOTURE: "Clôturé",
}

export const PLACEMENT_STATUS_ICONS: Record<PlacementStatus, IconComponent> = tintedIcons({
  EN_COURS: [CircleDashed, "info"],
  EN_PAUSE: [CirclePause, "warning"],
  CLOTURE: [CircleCheck, "muted"],
})

export const PLACEMENT_FIELD_LABELS = {
  // En-tête de la première colonne, qui nomme la fiche entière.
  placement: "Placement",
  name: "Nom",
  company: "Établissement",
  category: "Catégorie",
  vehicle: "Support",
  monthlyPayment: "Versement mensuel",
  paymentDay: "Jour du versement",
  targetShare: "Cible (%)",
  targetShareColumn: "Cible",
  status: "Statut",
  value: "Valeur",
  paidInOfYear: (year: number) => `Versé en ${year}`,
  gainOfYear: (year: number) => `Gain de ${year}`,
  statementOn: "Relevé le",
  notes: "Notes",
} as const

export const STATEMENT_FIELD_LABELS = {
  value: "Valeur",
  on: "Relevé le",
  paidIn: "Versé depuis le dernier relevé",
  paidInColumn: "Versé",
  gainColumn: "Gain",
  report: "Rapport",
} as const

export type GainUnknownReason = "first" | "no_start" | "paid_in_missing"

export const GAIN_UNKNOWN_HINTS: Record<GainUnknownReason, string> = {
  first: "Premier relevé : le gain se calcule à partir du suivant",
  no_start: "Aucun relevé avant cette année : le gain se calcule à partir de l'année suivante",
  paid_in_missing: "Versements non saisis : le gain ne se calcule pas",
}

// `rate` nul : les retraits ne laissent aucun capital auquel rapporter le gain.
export type Gain =
  | { readonly kind: "known"; readonly cents: number; readonly rate: number | null }
  | { readonly kind: "unknown"; readonly reason: GainUnknownReason }

// La même cause, dite à la suite d'« Inconnu » là où aucune infobulle ne la porte.
export const GAIN_UNKNOWN_CAUSES: Record<GainUnknownReason, string> = {
  first: "premier relevé",
  no_start: "aucun relevé avant cette année",
  paid_in_missing: "versements non saisis",
}

// Ce qu'un écran montre d'un gain : celui d'un relevé ou celui d'une année.
export type ShownGain = Gain | { readonly kind: "empty" }

export type YearFigures =
  | { readonly kind: "empty" }
  | {
      readonly kind: "unknown"
      readonly reason: GainUnknownReason
      readonly paidInCents: number | null
    }
  | {
      readonly kind: "known"
      readonly paidInCents: number
      readonly gainCents: number
      readonly rate: number | null
    }

export function latestStatement(
  placement: Pick<PlacementLine, "statements">,
): StatementLine | null {
  return placement.statements[0] ?? null
}

// Exhaustive : une catégorie ajoutée doit dire sa nature.
const INVESTED_CATEGORIES: Record<PlacementCategory, boolean> = {
  ACTIONS: true,
  OR: true,
  CRYPTO: true,
  EPARGNE: false,
  RETRAITE: false,
}

export const isInvested = ({ category }: Pick<PlacementLine, "category">): boolean =>
  INVESTED_CATEGORIES[category]

export type TargetShareIssue = "target_missing" | "target_not_allowed"

// Un placement investi porte toujours une cible, l'épargne et la retraite jamais.
export function targetShareIssue(
  placement: Pick<PlacementLine, "category" | "targetShare">,
): TargetShareIssue | null {
  const targeted = placement.targetShare !== null
  if (isInvested(placement) === targeted) return null
  return targeted ? "target_not_allowed" : "target_missing"
}

type PaymentSchedule = Pick<PlacementLine, "status" | "monthlyPaymentCents" | "paymentDay">

export const lacksPaymentDay = ({
  monthlyPaymentCents,
  paymentDay,
}: Pick<PlacementLine, "monthlyPaymentCents" | "paymentDay">): boolean =>
  monthlyPaymentCents > 0 && paymentDay === null

export const isFed = (placement: Pick<PlacementLine, "status" | "monthlyPaymentCents">): boolean =>
  placement.status === "EN_COURS" && placement.monthlyPaymentCents > 0

const scheduledPaymentDay = (placement: PaymentSchedule): number | null =>
  isFed(placement) ? placement.paymentDay : null

// Jours de versement dans `]after, upTo]`.
function paymentsBetween(after: Date, upTo: Date, paymentDay: number): number {
  const months = differenceInCalendarMonths(upTo, after, { in: UTC }) + 1
  return chargeDatesFrom(after, paymentDay, months).filter((day) => day > after && day <= upTo)
    .length
}

export function suggestedPaidInCents(
  placement: PaymentSchedule,
  previousOn: Date | null,
  on: Date,
): { readonly cents: number; readonly payments: number } | null {
  if (previousOn === null) return null
  const paymentDay = scheduledPaymentDay(placement)
  const payments = paymentDay === null ? 0 : paymentsBetween(previousOn, on, paymentDay)
  return { cents: payments * placement.monthlyPaymentCents, payments }
}

// Le relevé précédent d'une date : le plus récent strictement avant elle, celui qu'on modifie exclu.
export function previousStatement<
  S extends { readonly id: PlacementStatementId; readonly on: Date },
>(statements: readonly S[], on: Date, editedId?: PlacementStatementId | null): S | null {
  return statements
    .filter((statement) => statement.on < on && statement.id !== editedId)
    .reduce<S | null>(
      (latest, statement) => (latest === null || statement.on > latest.on ? statement : latest),
      null,
    )
}

export function proposedPaidIn(
  placement: PaymentSchedule & {
    readonly statements: readonly (StatementLine & { readonly id: PlacementStatementId })[]
  },
  on: Date,
  editedId?: PlacementStatementId,
) {
  const previous = previousStatement(placement.statements, on, editedId)
  return suggestedPaidInCents(placement, previous?.on ?? null, on)
}

export function nextPaymentOn(placement: PaymentSchedule, today: Date): Date | null {
  const paymentDay = scheduledPaymentDay(placement)
  if (paymentDay === null) return null
  return chargeDatesFrom(today, paymentDay, 2).find((day) => day >= today) ?? null
}

export const gainRate = (cents: number, base: number): number | null =>
  base > 0 ? cents / base : null

export function statementGain(statement: StatementLine, previous: StatementLine | null): Gain {
  if (previous === null) return { kind: "unknown", reason: "first" }
  if (statement.paidInCents === null) return { kind: "unknown", reason: "paid_in_missing" }
  const base = previous.valueCents + statement.paidInCents
  const cents = statement.valueCents - base
  return { kind: "known", cents, rate: gainRate(cents, base) }
}

export function yearFigures(
  placement: Pick<PlacementLine, "statements">,
  year: number,
): YearFigures {
  const inYear = placement.statements.filter(({ on }) => on.getUTCFullYear() === year)
  const [last] = inYear
  if (last === undefined) return { kind: "empty" }
  // Le premier relevé n'a pas de versé, pas même celui resté sur un relevé devenu premier.
  const counted = inYear.filter((statement) => statement !== placement.statements.at(-1))
  const entered = counted.flatMap(({ paidInCents }) => paidInCents ?? [])
  const paidInCents = entered.length > 0 && entered.length === counted.length ? sum(entered) : null
  const start = placement.statements.find(({ on }) => on.getUTCFullYear() < year)
  if (start === undefined) {
    // Seul en tout, le relevé attend le suivant ; sinon le gain n'arrive qu'avec l'année d'après.
    const reason = placement.statements.length === 1 ? "first" : "no_start"
    return { kind: "unknown", reason, paidInCents }
  }
  if (paidInCents === null) return { kind: "unknown", reason: "paid_in_missing", paidInCents }
  const base = start.valueCents + paidInCents
  const gainCents = last.valueCents - base
  return { kind: "known", paidInCents, gainCents, rate: gainRate(gainCents, base) }
}

export const yearGain = (figures: YearFigures): ShownGain =>
  figures.kind === "known"
    ? { kind: "known", cents: figures.gainCents, rate: figures.rate }
    : figures

const GAIN_RATE = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
})

export const formatGainRate = (rate: number): string => typographicMinus(GAIN_RATE.format(rate))

// Part d'un total, en points : « 70 % ».
export const formatShare = (points: number): string => formatBasisPoints(Math.round(points) * 100)

// Arrondi comme `formatGap` : un écart écrit « 0 pt » ne penche d'aucun côté.
export function gapPosition(points: number): string {
  if (Math.round(Math.abs(points)) === 0) return "sur la cible"
  return points < 0 ? "sous la cible" : "au-dessus de la cible"
}

const GAP_POINTS = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 0,
  signDisplay: "exceptZero",
})

export function formatGap(points: number): string {
  const unit = Math.round(Math.abs(points)) > 1 ? "pts" : "pt"
  return `${typographicMinus(GAP_POINTS.format(points))}\u00a0${unit}`
}
