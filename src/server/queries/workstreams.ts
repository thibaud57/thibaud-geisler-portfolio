import "server-only"

import type {
  Prisma,
  WorkstreamPriority,
  WorkstreamStatus,
  WorkstreamType,
} from "@/generated/prisma/client"
import {
  opportunityIdSchema,
  workstreamEpicIdSchema,
  workstreamIdSchema,
  workstreamNoteIdSchema,
  workstreamOpenPointIdSchema,
  workstreamTaskIdSchema,
  type OpportunityId,
  type WorkstreamEpicId,
  type WorkstreamId,
  type WorkstreamNoteId,
  type WorkstreamOpenPointId,
  type WorkstreamTaskId,
} from "@/lib/ids"
import type { PhasePeriod } from "@/lib/missions/phases"
import {
  compareWorkstreams,
  notesInPeriod,
  openPointsInPeriod,
  taskProgress,
  tasksDoneInPeriod,
  type WorkstreamPeriodItems,
} from "@/lib/missions/workstreams"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"

export interface WorkstreamRow {
  readonly id: WorkstreamId
  readonly title: string
  readonly status: WorkstreamStatus
  readonly priority: WorkstreamPriority
  readonly types: readonly WorkstreamType[]
  readonly estimatedDays: number | null
  readonly takenOn: Date
  readonly taskProgress: { readonly done: number; readonly total: number }
  readonly openPointsCount: number
}

export interface WorkstreamTaskItem {
  readonly id: WorkstreamTaskId
  readonly label: string
  readonly epicId: WorkstreamEpicId | null
  readonly epic: string | null
  readonly doneOn: Date | null
}

export interface WorkstreamEpicItem {
  readonly id: WorkstreamEpicId
  readonly name: string
}

export interface WorkstreamEpicDetail extends WorkstreamEpicItem {
  readonly tasks: readonly WorkstreamTaskItem[]
}

export interface WorkstreamOpenPointItem {
  readonly id: WorkstreamOpenPointId
  readonly text: string
  readonly openedOn: Date
  readonly resolvedOn: Date | null
  readonly resolution: string | null
}

export interface WorkstreamNoteItem {
  readonly id: WorkstreamNoteId
  readonly date: Date
  readonly text: string
}

export interface LinkedWorkstream {
  readonly id: WorkstreamId
  readonly title: string
  readonly status: WorkstreamStatus
}

export interface WorkstreamDetail extends WorkstreamRow {
  readonly opportunityId: OpportunityId
  readonly details: string | null
  readonly version: string
  // Du plus récent au plus ancien, vides compris.
  readonly epics: readonly WorkstreamEpicDetail[]
  readonly looseTasks: readonly WorkstreamTaskItem[]
  readonly openPoints: readonly WorkstreamOpenPointItem[]
  readonly resolvedPoints: readonly WorkstreamOpenPointItem[]
  readonly notes: readonly WorkstreamNoteItem[]
  readonly links: readonly LinkedWorkstream[]
}

// Annoté, sans `as const` : Prisma refuse un tuple en lecture seule.
const openPointOrder: Prisma.WorkstreamOpenPointOrderByWithRelationInput = { createdAt: "asc" }

const noteOrder: Prisma.WorkstreamNoteOrderByWithRelationInput[] = [
  { date: "desc" },
  { createdAt: "desc" },
]

const workstreamRowSelect = {
  id: true,
  title: true,
  status: true,
  priority: true,
  types: true,
  estimatedDays: true,
  takenOn: true,
  tasks: { select: { doneOn: true } },
  // Compteur seul : les points résolus ne sortent pas de la base pour la liste.
  _count: { select: { openPoints: { where: { resolvedOn: null } } } },
} as const

type WorkstreamRowData = Prisma.WorkstreamGetPayload<{ select: typeof workstreamRowSelect }>

const toWorkstreamRow = (row: WorkstreamRowData): WorkstreamRow => ({
  id: workstreamIdSchema.parse(row.id),
  title: row.title,
  status: row.status,
  priority: row.priority,
  types: row.types,
  estimatedDays: row.estimatedDays,
  takenOn: row.takenOn,
  taskProgress: taskProgress(row.tasks),
  openPointsCount: row._count.openPoints,
})

export async function findMissionWorkstreamsForAdmin(
  opportunityId: OpportunityId,
): Promise<WorkstreamRow[]> {
  const rows = await prisma.workstream.findMany({
    where: { opportunityId },
    select: workstreamRowSelect,
  })
  return rows.map(toWorkstreamRow).toSorted(compareWorkstreams)
}

const taskSelect = {
  id: true,
  label: true,
  epicId: true,
  epic: { select: { name: true } },
  doneOn: true,
} as const

// `id` départage deux epics nés le même instant : l'uuid suit l'ordre de création.
const epicOrder: Prisma.WorkstreamEpicOrderByWithRelationInput[] = [
  { createdAt: "desc" },
  { id: "desc" },
]

const epicSelect = { id: true, name: true } as const

const openPointSelect = {
  id: true,
  text: true,
  openedOn: true,
  resolvedOn: true,
  resolution: true,
} as const

const noteSelect = { id: true, date: true, text: true } as const

const linkedSelect = { select: { id: true, title: true, status: true } } as const

const workstreamDetailSelect = {
  ...workstreamRowSelect,
  opportunityId: true,
  details: true,
  updatedAt: true,
  tasks: { orderBy: { createdAt: "asc" }, select: taskSelect },
  epics: { orderBy: epicOrder, select: epicSelect },
  openPoints: { orderBy: openPointOrder, select: openPointSelect },
  notes: { orderBy: noteOrder, select: noteSelect },
  linksAsA: { orderBy: { createdAt: "asc" }, select: { createdAt: true, b: linkedSelect } },
  linksAsB: { orderBy: { createdAt: "asc" }, select: { createdAt: true, a: linkedSelect } },
} as const

type WorkstreamDetailData = Prisma.WorkstreamGetPayload<{ select: typeof workstreamDetailSelect }>

const toLinked = (row: {
  id: string
  title: string
  status: WorkstreamStatus
}): LinkedWorkstream => ({
  id: workstreamIdSchema.parse(row.id),
  title: row.title,
  status: row.status,
})

// Le lien est un couple non ordonné : le chantier lu est `aId` ou `bId`, l'autre côté est celui à rendre.
const toLinks = (row: WorkstreamDetailData): LinkedWorkstream[] =>
  [
    ...row.linksAsA.map((link) => ({ createdAt: link.createdAt, other: link.b })),
    ...row.linksAsB.map((link) => ({ createdAt: link.createdAt, other: link.a })),
  ]
    .toSorted((x, y) => x.createdAt.getTime() - y.createdAt.getTime())
    .map((link) => toLinked(link.other))

const toOpenPoint = <T extends { id: string }>(row: T) => ({
  ...row,
  id: workstreamOpenPointIdSchema.parse(row.id),
})

const toNote = <T extends { id: string }>(row: T) => ({
  ...row,
  id: workstreamNoteIdSchema.parse(row.id),
})

const toTask = <T extends { id: string; epicId: string | null; epic: { name: string } | null }>(
  row: T,
) => ({
  ...row,
  id: workstreamTaskIdSchema.parse(row.id),
  epicId: workstreamEpicIdSchema.nullable().parse(row.epicId),
  epic: row.epic?.name ?? null,
})

const toEpic = <T extends { id: string }>(row: T) => ({
  ...row,
  id: workstreamEpicIdSchema.parse(row.id),
})

function toWorkstreamDetail(row: WorkstreamDetailData): WorkstreamDetail {
  const tasks = row.tasks.map(toTask)
  const points = row.openPoints.map(toOpenPoint)
  return {
    ...toWorkstreamRow(row),
    opportunityId: opportunityIdSchema.parse(row.opportunityId),
    details: row.details,
    version: recordVersion([row.updatedAt]),
    epics: row.epics.map((epic) => ({
      ...toEpic(epic),
      tasks: tasks.filter((task) => task.epicId === epic.id),
    })),
    looseTasks: tasks.filter((task) => task.epicId === null),
    openPoints: points.filter((point) => point.resolvedOn === null),
    resolvedPoints: points
      .flatMap((point) =>
        point.resolvedOn === null ? [] : [{ ...point, resolvedOn: point.resolvedOn }],
      )
      .toSorted((x, y) => y.resolvedOn.getTime() - x.resolvedOn.getTime()),
    notes: row.notes.map(toNote),
    links: toLinks(row),
  }
}

export async function findWorkstreamForAdmin(id: WorkstreamId): Promise<WorkstreamDetail | null> {
  const row = await prisma.workstream.findUnique({ where: { id }, select: workstreamDetailSelect })
  return row && toWorkstreamDetail(row)
}

export async function findMissionWorkstreamDetailsForAdmin(
  opportunityId: OpportunityId,
): Promise<WorkstreamDetail[]> {
  const rows = await prisma.workstream.findMany({
    where: { opportunityId },
    select: workstreamDetailSelect,
  })
  return rows.map(toWorkstreamDetail).toSorted(compareWorkstreams)
}

// Filtrés par les règles pures (`notesInPeriod`, etc.) : une seule définition de « dans la période ».
export async function findWorkstreamItemsInPeriod(
  opportunityId: OpportunityId,
  period: PhasePeriod,
): Promise<WorkstreamPeriodItems[]> {
  const rows = await prisma.workstream.findMany({
    where: { opportunityId },
    select: {
      id: true,
      title: true,
      priority: true,
      takenOn: true,
      notes: { orderBy: { date: "asc" }, select: { date: true, text: true } },
      tasks: {
        where: { doneOn: { not: null } },
        orderBy: { doneOn: "asc" },
        select: { label: true, doneOn: true, epic: { select: { name: true } } },
      },
      openPoints: {
        orderBy: openPointOrder,
        select: { text: true, openedOn: true, resolvedOn: true },
      },
    },
  })
  return rows
    .toSorted(compareWorkstreams)
    .map((row) => ({
      workstreamId: workstreamIdSchema.parse(row.id),
      title: row.title,
      notes: notesInPeriod(row.notes, period),
      tasks: tasksDoneInPeriod(row.tasks, period).map(({ epic, ...task }) => ({
        ...task,
        epic: epic?.name ?? null,
      })),
      openPoints: openPointsInPeriod(row.openPoints, period),
    }))
    .filter((item) => item.notes.length > 0 || item.tasks.length > 0 || item.openPoints.length > 0)
}

export type WorkstreamItemEntity =
  "workstream-epic" | "workstream-task" | "workstream-open-point" | "workstream-note"

interface WorkstreamItemByEntity {
  "workstream-epic": WorkstreamEpicItem
  "workstream-task": WorkstreamTaskItem
  "workstream-open-point": WorkstreamOpenPointItem
  "workstream-note": WorkstreamNoteItem
}

export type WorkstreamItemRead<E extends WorkstreamItemEntity> = WorkstreamItemByEntity[E] & {
  readonly workstreamId: WorkstreamId
}

interface ItemReader<E extends WorkstreamItemEntity> {
  find(id: string): Promise<WorkstreamItemRead<E> | null>
  list(workstreamId: WorkstreamId): Promise<WorkstreamItemRead<E>[]>
}

const withWorkstream = <T extends { workstreamId: string }>(item: T) => ({
  ...item,
  workstreamId: workstreamIdSchema.parse(item.workstreamId),
})

// Le `select` d'un élément est celui du détail d'un chantier, l'id du chantier en plus.
const taskItemSelect = { ...taskSelect, workstreamId: true } as const
const epicItemSelect = { ...epicSelect, workstreamId: true } as const
const openPointItemSelect = { ...openPointSelect, workstreamId: true } as const
const noteItemSelect = { ...noteSelect, workstreamId: true } as const

// Un lecteur par sorte d'élément : `select` et ordre d'affichage du `02`, l'id du chantier en plus.
const itemReaders: { [E in WorkstreamItemEntity]: ItemReader<E> } = {
  "workstream-epic": {
    find: async (id) => {
      const row = await prisma.workstreamEpic.findUnique({ where: { id }, select: epicItemSelect })
      return row && withWorkstream(toEpic(row))
    },
    list: async (workstreamId) => {
      const rows = await prisma.workstreamEpic.findMany({
        where: { workstreamId },
        orderBy: epicOrder,
        select: epicItemSelect,
      })
      return rows.map((row) => withWorkstream(toEpic(row)))
    },
  },
  "workstream-task": {
    find: async (id) => {
      const row = await prisma.workstreamTask.findUnique({ where: { id }, select: taskItemSelect })
      return row && withWorkstream(toTask(row))
    },
    list: async (workstreamId) => {
      const rows = await prisma.workstreamTask.findMany({
        where: { workstreamId },
        orderBy: { createdAt: "asc" },
        select: taskItemSelect,
      })
      return rows.map((row) => withWorkstream(toTask(row)))
    },
  },
  "workstream-open-point": {
    find: async (id) => {
      const row = await prisma.workstreamOpenPoint.findUnique({
        where: { id },
        select: openPointItemSelect,
      })
      return row && withWorkstream(toOpenPoint(row))
    },
    list: async (workstreamId) => {
      const rows = await prisma.workstreamOpenPoint.findMany({
        where: { workstreamId },
        orderBy: openPointOrder,
        select: openPointItemSelect,
      })
      return rows.map((row) => withWorkstream(toOpenPoint(row)))
    },
  },
  "workstream-note": {
    find: async (id) => {
      const row = await prisma.workstreamNote.findUnique({
        where: { id },
        select: noteItemSelect,
      })
      return row && withWorkstream(toNote(row))
    },
    list: async (workstreamId) => {
      const rows = await prisma.workstreamNote.findMany({
        where: { workstreamId },
        orderBy: noteOrder,
        select: noteItemSelect,
      })
      return rows.map((row) => withWorkstream(toNote(row)))
    },
  },
}

const readerOf = <E extends WorkstreamItemEntity>(entity: E): ItemReader<E> => itemReaders[entity]

export const findWorkstreamItemForAdmin = <E extends WorkstreamItemEntity>(
  entity: E,
  id: string,
): Promise<WorkstreamItemRead<E> | null> => readerOf(entity).find(id)

export const findWorkstreamItemsForAdmin = <E extends WorkstreamItemEntity>(
  entity: E,
  workstreamId: WorkstreamId,
): Promise<WorkstreamItemRead<E>[]> => readerOf(entity).list(workstreamId)

export interface WorkstreamSearchRow {
  readonly id: WorkstreamId
  readonly title: string
  readonly status: WorkstreamStatus
  readonly missionTitle: string
}

// Tous les chantiers des missions : la table est petite en usage mono-utilisateur, le filtre par nom se fait dans l'outil.
export async function findWorkstreamSearchRows(): Promise<WorkstreamSearchRow[]> {
  const rows = await prisma.workstream.findMany({
    select: { id: true, title: true, status: true, opportunity: { select: { title: true } } },
    orderBy: { createdAt: "asc" },
  })
  return rows.map((row) => ({
    id: workstreamIdSchema.parse(row.id),
    title: row.title,
    status: row.status,
    missionTitle: row.opportunity.title,
  }))
}
