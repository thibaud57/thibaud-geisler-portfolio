import type {
  DeliverableStatus,
  WorkstreamPriority,
  WorkstreamStatus,
  WorkstreamType,
} from "@/generated/prisma/client"
import { dayInPeriod, type PhasePeriod } from "@/lib/missions/phases"

export const WORKSTREAM_STATUS_LABELS: Record<WorkstreamStatus, string> = {
  BACKLOG: "Backlog",
  EN_COURS: "En cours",
  FAIT: "Fait",
  EN_PAUSE: "En pause",
  ABANDONNE: "Abandonné",
}

export const WORKSTREAM_PRIORITY_LABELS: Record<WorkstreamPriority, string> = {
  HAUTE: "Haute",
  MOYENNE: "Moyenne",
  BASSE: "Basse",
}

export const WORKSTREAM_TYPE_LABELS: Record<WorkstreamType, string> = {
  ANALYSE: "Analyse",
  ARCHITECTURE: "Architecture",
  DEVELOPPEMENT: "Développement",
  CADRAGE: "Cadrage",
  MENTORAT: "Mentorat",
  OFFRES: "Offres",
  FORMATION: "Formation",
  SUPPORT: "Support",
  INFRA: "Infra",
}

export const DELIVERABLE_STATUS_LABELS: Record<DeliverableStatus, string> = {
  PREVU: "Prévu",
  EN_COURS: "En cours",
  EN_PAUSE: "En pause",
  FAIT: "Fait",
}

// Titres seuls, deux lignes vides entre eux : le propriétaire remplit le corps depuis l'éditeur.
export const WORKSTREAM_DETAILS_TEMPLATE = `# 🎯 Contexte


# 🔗 Ressources
`

const PRIORITY_RANK: Record<WorkstreamPriority, number> = { HAUTE: 0, MOYENNE: 1, BASSE: 2 }

export function compareWorkstreams(
  a: { priority: WorkstreamPriority; takenOn: Date },
  b: { priority: WorkstreamPriority; takenOn: Date },
): number {
  return (
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
    a.takenOn.getTime() - b.takenOn.getTime()
  )
}

export function taskProgress(tasks: readonly { doneOn: Date | null }[]): {
  done: number
  total: number
} {
  return { done: tasks.filter((task) => task.doneOn !== null).length, total: tasks.length }
}

// Un livrable en pause reprend, un livrable fait reste fait : le cycle n'a pas de retour.
const NEXT_DELIVERABLE_STATUS: Record<DeliverableStatus, DeliverableStatus> = {
  PREVU: "EN_COURS",
  EN_COURS: "FAIT",
  FAIT: "FAIT",
  EN_PAUSE: "EN_COURS",
}

export function nextDeliverableStatus(status: DeliverableStatus): DeliverableStatus {
  return NEXT_DELIVERABLE_STATUS[status]
}

export function notesInPeriod<T extends { date: Date }>(
  notes: readonly T[],
  period: PhasePeriod,
): T[] {
  return notes.filter((note) => dayInPeriod(note.date, period))
}

// « Ouvert dans la période » : ouvert au plus tard le dernier jour et non résolu avant le premier.
export function openPointsInPeriod<T extends { openedOn: Date; resolvedOn: Date | null }>(
  points: readonly T[],
  period: PhasePeriod,
): T[] {
  return points.filter(
    (point) =>
      point.openedOn <= period.endDate &&
      (point.resolvedOn === null || point.resolvedOn >= period.startDate),
  )
}

// « Avancé » = passé En cours ou Fait : un statut changé vers En pause ou Prévu n'est pas une avancée.
export function deliverablesAdvancedInPeriod<
  T extends { status: DeliverableStatus; statusChangedOn: Date },
>(items: readonly T[], period: PhasePeriod): T[] {
  return items.filter(
    (item) =>
      (item.status === "EN_COURS" || item.status === "FAIT") &&
      dayInPeriod(item.statusChangedOn, period),
  )
}

// Sans groupe d'abord, puis les groupes dans l'ordre de première apparition.
export function groupItems<T extends { group: string | null }>(
  items: readonly T[],
): { group: string | null; items: T[] }[] {
  const groups = [...new Set(items.map((item) => item.group))].toSorted(
    (a, b) => Number(a !== null) - Number(b !== null),
  )
  return groups.map((group) => ({ group, items: items.filter((item) => item.group === group) }))
}
