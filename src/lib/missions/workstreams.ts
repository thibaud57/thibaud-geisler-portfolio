import {
  Blocks,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CirclePause,
  CircleX,
  Code,
  HeartHandshake,
  LifeBuoy,
  Package,
  Presentation,
  ScanSearch,
  Server,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Target,
} from "lucide-react"

import type {
  DeliverableStatus,
  WorkstreamPriority,
  WorkstreamStatus,
  WorkstreamType,
} from "@/generated/prisma/client"
import type { IconComponent } from "@/lib/icons"
import type { WorkstreamId } from "@/lib/ids"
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

// Un même mot pour la colonne, la vue détail et le formulaire.
export const WORKSTREAM_FIELD_LABELS = {
  title: "Titre",
  status: "Statut",
  priority: "Priorité",
  types: "Type",
  estimatedDays: "Estimation",
  takenOn: "Prise en charge",
  details: "Détails",
  tasks: "Tâches",
  deliverables: "Livrables",
  openPoints: "Points ouverts",
  notes: "Notes",
  actions: "Actions",
} as const

// Le formulaire précise l'unité que la colonne et la vue détail portent dans leurs valeurs (« 8 j »).
export const WORKSTREAM_ESTIMATE_FORM_LABEL = `${WORKSTREAM_FIELD_LABELS.estimatedDays} (j)`

export const WORKSTREAM_STATUS_ICONS: Record<WorkstreamStatus, IconComponent | null> = {
  BACKLOG: CircleDot,
  EN_COURS: CircleDashed,
  FAIT: CircleCheck,
  EN_PAUSE: CirclePause,
  ABANDONNE: CircleX,
}

export const WORKSTREAM_PRIORITY_ICONS: Record<WorkstreamPriority, IconComponent | null> = {
  HAUTE: SignalHigh,
  MOYENNE: SignalMedium,
  BASSE: SignalLow,
}

export const WORKSTREAM_TYPE_ICONS: Record<WorkstreamType, IconComponent | null> = {
  ANALYSE: ScanSearch,
  ARCHITECTURE: Blocks,
  DEVELOPPEMENT: Code,
  CADRAGE: Target,
  MENTORAT: HeartHandshake,
  OFFRES: Package,
  FORMATION: Presentation,
  SUPPORT: LifeBuoy,
  INFRA: Server,
}

export const DELIVERABLE_STATUS_ICONS: Record<DeliverableStatus, IconComponent | null> = {
  PREVU: Circle,
  EN_COURS: CircleDashed,
  EN_PAUSE: CirclePause,
  FAIT: CircleCheck,
}

export const OPEN_POINT_ICON = CircleAlert
export const RESOLVED_POINT_ICON = CircleCheck

type WorkstreamTone = "muted" | "info" | "success" | "warning" | "destructive"

export const WORKSTREAM_STATUS_TONES: Record<WorkstreamStatus, WorkstreamTone> = {
  BACKLOG: "muted",
  EN_COURS: "info",
  FAIT: "success",
  EN_PAUSE: "warning",
  ABANDONNE: "destructive",
}

export const DELIVERABLE_STATUS_TONES: Record<DeliverableStatus, WorkstreamTone> = {
  PREVU: "muted",
  EN_COURS: "info",
  EN_PAUSE: "warning",
  FAIT: "success",
}

// Le token colore le glyphe seul (docs/DESIGN.md § Icônes).
export const TONE_TEXT_CLASS: Record<WorkstreamTone, string> = {
  muted: "text-muted-foreground",
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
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

export interface WorkstreamPeriodItems {
  readonly workstreamId: WorkstreamId
  readonly title: string
  readonly notes: readonly { readonly date: Date; readonly text: string }[]
  readonly deliverables: readonly {
    readonly label: string
    readonly status: DeliverableStatus
    readonly statusChangedOn: Date
  }[]
  readonly openPoints: readonly {
    readonly text: string
    readonly openedOn: Date
    readonly resolvedOn: Date | null
  }[]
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
