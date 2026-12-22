import { CalendarClock, CircleCheck, CirclePlay, PenLine } from "lucide-react"

import type { IconComponent } from "@/lib/icons"
import { tintedIcons } from "@/lib/tinted-icon"

export type PhaseStatus = "A_SIGNER" | "A_VENIR" | "EN_COURS" | "TERMINEE"

export const PHASE_STATUS_LABELS: Record<PhaseStatus, string> = {
  A_SIGNER: "À signer",
  A_VENIR: "À venir",
  EN_COURS: "En cours",
  TERMINEE: "Terminée",
}

export const PHASE_STATUS_ICONS: Record<PhaseStatus, IconComponent | null> = tintedIcons({
  A_SIGNER: [PenLine, "warning"],
  A_VENIR: [CalendarClock, "muted"],
  EN_COURS: [CirclePlay, "info"],
  TERMINEE: [CircleCheck, "success"],
})

// Un même mot pour la colonne, la vue détail et le formulaire.
export const PHASE_FIELD_LABELS = {
  label: "Phase",
  contractorId: "Cocontractant",
  period: "Période",
  startDate: "Début",
  endDate: "Fin",
  dailyRate: "TJM",
  days: "Jours",
  soldDays: "Jours vendus",
  consumedDays: "Jours consommés",
  remainingDays: "Reste à consommer",
  amount: "Montant",
  soldAmount: "Montant vendu",
  document: "Pièce contractuelle",
  status: "Statut",
} as const

// Jours calendaires (colonnes `@db.Date`, minuit UTC), bornes incluses.
export interface PhasePeriod {
  readonly startDate: Date
  readonly endDate: Date
}

export function phaseAmount(phase: { dailyRate: number; soldDays: number }): number {
  return phase.dailyRate * phase.soldDays
}

export function consumedDays(reports: readonly { workedDays: number }[]): number {
  return reports.reduce((total, report) => total + report.workedDays, 0)
}

// Facturé à ce jour : les jours des CRA envoyés au TJM de leur phase, un brouillon ne se facture pas
// encore. `null` tant qu'aucun CRA n'est envoyé.
export function billedAmount(
  phases: readonly { id: string; dailyRate: number }[],
  reports: readonly { phaseId: string; workedDays: number; sentAt: Date | null }[],
): number | null {
  const sent = reports.filter((report) => report.sentAt !== null)
  if (sent.length === 0) return null
  return phases.reduce(
    (total, { id, dailyRate }) =>
      total + dailyRate * consumedDays(sent.filter((report) => report.phaseId === id)),
    0,
  )
}

// Une phase sans pièce signée reste à signer, même échue : sa période n'engage personne.
export function phaseStatus(
  phase: PhasePeriod & { document: { signedAt: Date | null } | null },
  today: Date,
): PhaseStatus {
  if (phase.document?.signedAt == null) return "A_SIGNER"
  if (phase.startDate > today) return "A_VENIR"
  return phase.endDate < today ? "TERMINEE" : "EN_COURS"
}

export function dayInPeriod(day: Date, period: PhasePeriod): boolean {
  return period.startDate <= day && day <= period.endDate
}

export function periodsOverlap(a: PhasePeriod, b: PhasePeriod): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate
}

// `month` est un jour de la colonne `@db.Date` : seul son mois civil UTC compte.
export function monthBounds(month: Date): PhasePeriod {
  const year = month.getUTCFullYear()
  const index = month.getUTCMonth()
  return {
    startDate: new Date(Date.UTC(year, index, 1)),
    endDate: new Date(Date.UTC(year, index + 1, 0)),
  }
}

export function coversMonth(period: PhasePeriod, month: Date): boolean {
  return periodsOverlap(period, monthBounds(month))
}

export function proposedPhaseForMonth<T extends PhasePeriod>(
  phases: readonly T[],
  month: Date,
): T | null {
  const { startDate: firstDay } = monthBounds(month)
  return (
    phases.find((phase) => dayInPeriod(firstDay, phase)) ??
    phases.find((phase) => coversMonth(phase, month)) ??
    null
  )
}

export function phasesSpan(phases: readonly PhasePeriod[]): PhasePeriod | null {
  if (phases.length === 0) return null
  return {
    startDate: new Date(Math.min(...phases.map((phase) => phase.startDate.getTime()))),
    endDate: new Date(Math.max(...phases.map((phase) => phase.endDate.getTime()))),
  }
}
