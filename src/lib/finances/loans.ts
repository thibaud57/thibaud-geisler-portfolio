import {
  CircleCheck,
  CircleDashed,
  CirclePause,
  Clock,
  House,
  ShoppingCart,
  Users,
} from "lucide-react"

import type {
  Loan,
  LoanBalance,
  LoanDirection,
  LoanKind,
  LoanPhase,
  LoanPhaseNature,
} from "@/generated/prisma/client"
import { addUtcMonths } from "@/lib/date-time"
import type { IconComponent } from "@/lib/icons"
import { typedEuroCents } from "@/lib/schemas/fields"
import { sum } from "@/lib/sum"
import { tintedIcons } from "@/lib/tinted-icon"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminLoan } from "@/server/queries/finances"

// Tous les jours sont ceux des colonnes `@db.Date` : minuit UTC.
export type LoanPhaseLine = Readonly<
  Pick<LoanPhase, "nature" | "startsOn" | "endsOn" | "rateBp" | "paymentCents" | "insuranceCents">
>

export type LoanBalanceLine = Readonly<Pick<LoanBalance, "on" | "balanceCents">>

export interface LoanLine extends Readonly<
  Pick<Loan, "direction" | "capitalCents" | "startedOn" | "chargeDay">
> {
  readonly phases: readonly LoanPhaseLine[]
  readonly balances: readonly LoanBalanceLine[]
}

export const LOAN_KINDS = [
  "IMMOBILIER",
  "CONSOMMATION",
  "ENTRE_PROCHES",
] as const satisfies readonly LoanKind[]

export const LOAN_KIND_LABELS: Record<LoanKind, string> = {
  IMMOBILIER: "Immobilier",
  CONSOMMATION: "Consommation",
  ENTRE_PROCHES: "Entre proches",
}

export const LOAN_KIND_ICONS: Record<LoanKind, IconComponent> = {
  IMMOBILIER: House,
  CONSOMMATION: ShoppingCart,
  ENTRE_PROCHES: Users,
}

// Un proche se saisit par son nom, sans fiche d'entreprise.
export const isPrivateLoan = (kind: LoanKind): boolean => kind === "ENTRE_PROCHES"

export const LOAN_DIRECTIONS = ["EMPRUNTE", "PRETE"] as const satisfies readonly LoanDirection[]

export const LOAN_DIRECTION_LABELS: Record<LoanDirection, string> = {
  EMPRUNTE: "On me prête",
  PRETE: "Je prête",
}

// Ce qu'est la fiche, sous son nom.
export const LOAN_DIRECTION_SUBTITLES: Record<LoanDirection, string> = {
  EMPRUNTE: "Emprunt",
  PRETE: "Prêt accordé",
}

export const LOAN_PHASE_NATURES = [
  "AMORTISSEMENT",
  "DIFFERE",
  "SUSPENSION",
] as const satisfies readonly LoanPhaseNature[]

export const LOAN_PHASE_NATURE_LABELS: Record<LoanPhaseNature, string> = {
  AMORTISSEMENT: "Amortissement",
  DIFFERE: "Différé",
  SUSPENSION: "Suspension",
}

export const LOAN_PHASE_NATURE_ICONS: Record<LoanPhaseNature, IconComponent> = {
  AMORTISSEMENT: CircleDashed,
  DIFFERE: Clock,
  SUSPENSION: CirclePause,
}

export const LOAN_FIELD_LABELS = {
  // En-tête de la première colonne, qui nomme la fiche entière.
  loan: "Prêt",
  name: "Nom",
  kind: "Type",
  direction: "Qui prête",
  lender: "Prêteur",
  borrower: "Emprunteur",
  capital: "Capital",
  startedOn: "Début",
  balance: "Restant dû",
  balanceOn: "Restant dû au",
  payment: "Mensualité",
  insurance: "Assurance par mois",
  rate: "Taux annuel (%)",
  rateColumn: "Taux annuel",
  chargeDay: "Jour du prélèvement",
  status: "Statut",
  repaid: "Remboursé",
  end: "Fin",
  nextCharge: "Prochaine échéance",
  notes: "Notes",
  phaseNature: "Nature",
  phaseStartsOn: "Début",
  phaseEndsOn: "Fin",
} as const

export const LOAN_COUNTERPARTY_LABELS: Record<LoanDirection, string> = {
  EMPRUNTE: LOAN_FIELD_LABELS.lender,
  PRETE: LOAN_FIELD_LABELS.borrower,
}

export const LOAN_NO_INTEREST_LABEL = "Sans intérêt"
export const LOAN_UNKNOWN_END_LABEL = "Non calculable"

const LOAN_RATE = new Intl.NumberFormat("fr-FR", { style: "percent", minimumFractionDigits: 2 })

// Deux décimales, comme sur une offre de prêt.
export const formatLoanRate = (rateBp: number): string => LOAN_RATE.format(rateBp / 10000)

const REPAID_SHARE = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0 })

export const formatRepaidShare = (share: number): string => REPAID_SHARE.format(share)

export type LoanStatus = "EN_COURS" | "SUSPENDU" | "DIFFERE" | "SOLDE"

export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  EN_COURS: "En cours",
  SUSPENDU: "Suspendu",
  DIFFERE: "Différé",
  SOLDE: "Soldé",
}

export const LOAN_STATUS_ICONS: Record<LoanStatus, IconComponent> = tintedIcons({
  EN_COURS: [CircleDashed, "info"],
  SUSPENDU: [CirclePause, "warning"],
  DIFFERE: [Clock, "warning"],
  SOLDE: [CircleCheck, "success"],
})

const STATUS_BY_NATURE: Record<LoanPhaseNature, LoanStatus> = {
  AMORTISSEMENT: "EN_COURS",
  DIFFERE: "DIFFERE",
  SUSPENSION: "SUSPENDU",
}

// Au-delà, plus d'échéance à chercher et fin non calculable.
export const LOAN_HORIZON_MONTHS = 480

// Les phases ne se chevauchent pas : la dernière commencée est celle qui couvre le jour, ou qui se prolonge faute de suivante.
export function phaseOn<P extends LoanPhaseLine>(phases: readonly P[], day: Date): P | null {
  const started = phases.filter((phase) => phase.startsOn <= day)
  return started.toSorted((a, b) => b.startsOn.getTime() - a.startsOn.getTime())[0] ?? null
}

// Le taux d'une suspension ne dit rien du prêt : celui de la phase qui la précède, à défaut qui la suit.
export function shownRateBp(phases: readonly LoanPhaseLine[], day: Date): number | null {
  const current = phaseOn(phases, day)
  if (current?.nature !== "SUSPENSION") return current?.rateBp ?? null
  const others = phases.filter((phase) => phase.nature !== "SUSPENSION")
  const next = others.toSorted((a, b) => a.startsOn.getTime() - b.startsOn.getTime()).at(0)
  return (phaseOn(others, day) ?? next)?.rateBp ?? 0
}

function isPaidPhase(phase: Pick<LoanPhaseLine, "paymentCents" | "insuranceCents">): boolean {
  return phase.paymentCents + phase.insuranceCents > 0
}

// Un prêt garde toujours au moins un restant dû : un tableau vide lève.
export function latestBalance(loan: Pick<LoanLine, "balances">): LoanBalanceLine {
  return loan.balances.reduce((latest, balance) => (balance.on > latest.on ? balance : latest))
}

export function isRepaid(loan: Pick<LoanLine, "balances">): boolean {
  return latestBalance(loan).balanceCents === 0
}

export function loanStatus(loan: LoanLine, today: Date): LoanStatus {
  if (isRepaid(loan)) return "SOLDE"
  const phase = phaseOn(loan.phases, today)
  return phase === null ? "EN_COURS" : STATUS_BY_NATURE[phase.nature]
}

// La phase du jour, tant qu'il reste à payer.
export function currentPhase<P extends LoanPhaseLine>(
  loan: Pick<LoanLine, "balances"> & { readonly phases: readonly P[] },
  today: Date,
): P | null {
  return isRepaid(loan) ? null : phaseOn(loan.phases, today)
}

export function currentPaymentCents(loan: LoanLine, today: Date): number {
  const phase = currentPhase(loan, today)
  return phase === null ? 0 : phase.paymentCents + phase.insuranceCents
}

// Un prêt soldé n'a pas de mensualité à montrer, pas même zéro.
export function shownPaymentCents(loan: LoanLine, today: Date): number | null {
  return isRepaid(loan) ? null : currentPaymentCents(loan, today)
}

// Décision du propriétaire : un montant changé date le restant dû d'aujourd'hui, le même montant garde le jour du relevé.
export function balanceDayFor(typed: string, latest: LoanBalanceLine, today: Date): Date {
  return typedEuroCents(typed) === latest.balanceCents ? latest.on : today
}

// La situation saisie avec le prêt n'écrit la phase du jour que si elle amortit.
export function writablePhase<P extends LoanPhaseLine>(phase: P | null): P | null {
  return phase?.nature === "AMORTISSEMENT" ? phase : null
}

// Une échéance par mois depuis celui de `from`, comptée de janvier qui porte tout jour de prélèvement.
export function chargeDatesFrom(from: Date, chargeDay: number, count: number): readonly Date[] {
  const january = new Date(Date.UTC(from.getUTCFullYear(), 0, chargeDay))
  return Array.from({ length: count }, (_, offset) =>
    addUtcMonths(january, from.getUTCMonth() + offset),
  )
}

// Premier prélèvement, jour de lecture compris, sur une phase retenue.
function firstChargeOn(
  loan: LoanLine,
  today: Date,
  isRetained: (phase: LoanPhaseLine) => boolean,
): Date | null {
  if (isRepaid(loan)) return null
  const charges = chargeDatesFrom(today, loan.chargeDay, LOAN_HORIZON_MONTHS)
  const isDue = (day: Date) => {
    const phase = phaseOn(loan.phases, day)
    return day >= today && phase !== null && isRetained(phase)
  }
  return charges.find(isDue) ?? null
}

export function nextLoanChargeOn(loan: LoanLine, today: Date): Date | null {
  return firstChargeOn(loan, today, isPaidPhase)
}

// Une assurance reste due pendant une suspension : la reprise est le premier prélèvement hors d'elle.
export function loanResumesOn(loan: LoanLine, today: Date): Date | null {
  return firstChargeOn(loan, today, (phase) => phase.nature !== "SUSPENSION" && isPaidPhase(phase))
}

export function loanCounterparty(loan: Pick<AdminLoan, "company" | "counterpartyName">): string {
  const name = loan.company?.name ?? loan.counterpartyName
  // `Loan_counterparty_check` impose l'un des deux.
  if (name === null) throw new Error("Expected a loan to carry a company or a counterparty name")
  return name
}

// Les établissements financiers, plus l'entreprise que le prêt porte déjà.
export function loanLenders<C extends Pick<CompanyOption, "id" | "types">>(
  companies: readonly C[],
  currentCompanyId: string | null,
): readonly C[] {
  return companies.filter(
    (company) =>
      company.types.includes("ETABLISSEMENT_FINANCIER") || company.id === currentCompanyId,
  )
}

// La table mêle les deux sens : seul le prêt accordé, hors des totaux, se signale.
export function loanTableSubtitle(
  loan: Pick<AdminLoan, "direction" | "company" | "counterpartyName">,
): string {
  const counterparty = loanCounterparty(loan)
  return loan.direction === "PRETE"
    ? `${LOAN_DIRECTION_SUBTITLES.PRETE} · ${counterparty}`
    : counterparty
}

export function repaidShare(loan: Pick<LoanLine, "capitalCents" | "balances">): number {
  return Math.max(0, 1 - latestBalance(loan).balanceCents / loan.capitalCents)
}

export function isOwedLoan(loan: Pick<LoanLine, "direction" | "balances">): boolean {
  return loan.direction === "EMPRUNTE" && !isRepaid(loan)
}

export function owedMonthlyCents(loans: readonly LoanLine[], today: Date): number {
  return sum(loans.filter(isOwedLoan).map((loan) => currentPaymentCents(loan, today)))
}
