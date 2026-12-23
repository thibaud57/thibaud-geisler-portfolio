import {
  Blocks,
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
  WorkstreamPriority,
  WorkstreamStatus,
  WorkstreamType,
} from "@/generated/prisma/client"
import type { IconComponent } from "@/lib/icons"
import type { WorkstreamId } from "@/lib/ids"
import { dayInPeriod, type PhasePeriod } from "@/lib/missions/phases"
import { tintedIcons } from "@/lib/tinted-icon"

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
  openPoints: "Points ouverts",
  notes: "Notes",
  links: "Chantiers liés",
} as const

export const NO_EPIC_LABEL = "Sans epic"

// Le formulaire précise l'unité que la colonne et la vue détail portent dans leurs valeurs (« 8 j »).
export const WORKSTREAM_ESTIMATE_FORM_LABEL = `${WORKSTREAM_FIELD_LABELS.estimatedDays} (j)`

export const WORKSTREAM_STATUS_ICONS: Record<WorkstreamStatus, IconComponent | null> = tintedIcons({
  BACKLOG: [CircleDot, "muted"],
  EN_COURS: [CircleDashed, "info"],
  FAIT: [CircleCheck, "success"],
  EN_PAUSE: [CirclePause, "warning"],
  ABANDONNE: [CircleX, "destructive"],
})

// Seul niveau coloré, par exception : une catégorie ou un niveau reste neutre (docs/DESIGN.md § Composants, Badges).
export const WORKSTREAM_PRIORITY_ICONS: Record<WorkstreamPriority, IconComponent | null> =
  tintedIcons({
    HAUTE: [SignalHigh, "destructive"],
    MOYENNE: [SignalMedium, "warning"],
    BASSE: [SignalLow, "info"],
  })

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

export const OPEN_POINT_ICON = CircleAlert

// Titre seul : le propriétaire remplit le corps depuis l'éditeur.
export const WORKSTREAM_DETAILS_TEMPLATE = `# 🎯 Contexte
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

export interface WorkstreamPeriodItems {
  readonly workstreamId: WorkstreamId
  readonly title: string
  readonly notes: readonly { readonly date: Date; readonly text: string }[]
  readonly tasks: readonly {
    readonly label: string
    readonly epic: string | null
    readonly doneOn: Date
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

export function tasksDoneInPeriod<T extends { doneOn: Date | null }>(
  tasks: readonly T[],
  period: PhasePeriod,
): (T & { doneOn: Date })[] {
  return tasks.flatMap((task) =>
    task.doneOn !== null && dayInPeriod(task.doneOn, period)
      ? [{ ...task, doneOn: task.doneOn }]
      : [],
  )
}
