import "server-only"

import type {
  DeliverableStatus,
  Prisma,
  WorkstreamPriority,
  WorkstreamStatus,
  WorkstreamType,
} from "@/generated/prisma/client"
import {
  opportunityIdSchema,
  workstreamDeliverableIdSchema,
  workstreamIdSchema,
  workstreamNoteIdSchema,
  workstreamOpenPointIdSchema,
  workstreamTaskIdSchema,
  type OpportunityId,
  type WorkstreamDeliverableId,
  type WorkstreamId,
  type WorkstreamNoteId,
  type WorkstreamOpenPointId,
  type WorkstreamTaskId,
} from "@/lib/ids"
import type { PhasePeriod } from "@/lib/missions/phases"
import {
  compareWorkstreams,
  deliverablesAdvancedInPeriod,
  groupItems,
  notesInPeriod,
  openPointsInPeriod,
  taskProgress,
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
  readonly group: string | null
  readonly ticketRef: string | null
  readonly ticketUrl: string | null
  readonly doneOn: Date | null
}

export interface WorkstreamDeliverableItem {
  readonly id: WorkstreamDeliverableId
  readonly label: string
  readonly group: string | null
  readonly status: DeliverableStatus
  readonly statusChangedOn: Date
  readonly url: string | null
  readonly reference: string | null
  readonly fileName: string | null
  readonly size: number | null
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
  readonly taskGroups: readonly {
    readonly group: string | null
    readonly items: readonly WorkstreamTaskItem[]
  }[]
  readonly deliverableGroups: readonly {
    readonly group: string | null
    readonly items: readonly WorkstreamDeliverableItem[]
  }[]
  readonly groups: readonly string[]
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

const linkedSelect = { select: { id: true, title: true, status: true } } as const

const workstreamDetailSelect = {
  ...workstreamRowSelect,
  opportunityId: true,
  details: true,
  updatedAt: true,
  tasks: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      label: true,
      group: true,
      ticketRef: true,
      ticketUrl: true,
      doneOn: true,
    },
  },
  deliverables: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      label: true,
      group: true,
      status: true,
      statusChangedOn: true,
      url: true,
      reference: true,
      fileName: true,
      size: true,
    },
  },
  openPoints: {
    orderBy: openPointOrder,
    select: { id: true, text: true, openedOn: true, resolvedOn: true, resolution: true },
  },
  notes: {
    orderBy: noteOrder,
    select: { id: true, date: true, text: true },
  },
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

const toOpenPoint = (row: WorkstreamDetailData["openPoints"][number]): WorkstreamOpenPointItem => ({
  ...row,
  id: workstreamOpenPointIdSchema.parse(row.id),
})

function toWorkstreamDetail(row: WorkstreamDetailData): WorkstreamDetail {
  const taskGroups = groupItems(
    row.tasks.map((task) => ({ ...task, id: workstreamTaskIdSchema.parse(task.id) })),
  )
  const deliverableGroups = groupItems(
    row.deliverables.map((deliverable) => ({
      ...deliverable,
      id: workstreamDeliverableIdSchema.parse(deliverable.id),
    })),
  )
  const points = row.openPoints.map(toOpenPoint)
  return {
    ...toWorkstreamRow(row),
    opportunityId: opportunityIdSchema.parse(row.opportunityId),
    details: row.details,
    version: recordVersion([row.updatedAt]),
    taskGroups,
    deliverableGroups,
    groups: [
      ...new Set(
        [...taskGroups, ...deliverableGroups].flatMap(({ group }) =>
          group === null ? [] : [group],
        ),
      ),
    ],
    openPoints: points.filter((point) => point.resolvedOn === null),
    resolvedPoints: points
      .flatMap((point) =>
        point.resolvedOn === null ? [] : [{ ...point, resolvedOn: point.resolvedOn }],
      )
      .toSorted((x, y) => y.resolvedOn.getTime() - x.resolvedOn.getTime()),
    notes: row.notes.map((note) => ({ ...note, id: workstreamNoteIdSchema.parse(note.id) })),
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

export async function findDeliverableFileForAdmin(
  id: WorkstreamDeliverableId,
): Promise<{ fileKey: string; fileName: string } | null> {
  const row = await prisma.workstreamDeliverable.findUnique({
    where: { id },
    select: { fileKey: true, fileName: true },
  })
  if (!row) return null

  const { fileKey, fileName } = row
  return fileKey !== null && fileName !== null ? { fileKey, fileName } : null
}

// Notes, livrables et points ouverts filtrés par les règles pures (`notesInPeriod`, `deliverablesAdvancedInPeriod`, `openPointsInPeriod`) : une seule définition de « dans la période ».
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
      deliverables: {
        orderBy: { statusChangedOn: "asc" },
        select: { label: true, status: true, statusChangedOn: true },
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
      deliverables: deliverablesAdvancedInPeriod(row.deliverables, period),
      openPoints: openPointsInPeriod(row.openPoints, period),
    }))
    .filter(
      (item) => item.notes.length > 0 || item.deliverables.length > 0 || item.openPoints.length > 0,
    )
}

export type WorkstreamItemEntity =
  "workstream-task" | "workstream-deliverable" | "workstream-open-point" | "workstream-note"

interface WorkstreamItemByEntity {
  "workstream-task": WorkstreamTaskItem
  "workstream-deliverable": WorkstreamDeliverableItem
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

const withWorkstream = <T extends { id: string; workstreamId: string }>(row: T) => ({
  ...row,
  workstreamId: workstreamIdSchema.parse(row.workstreamId),
})

const taskSelect = {
  id: true,
  workstreamId: true,
  label: true,
  group: true,
  ticketRef: true,
  ticketUrl: true,
  doneOn: true,
} as const

const deliverableSelect = {
  id: true,
  workstreamId: true,
  label: true,
  group: true,
  status: true,
  statusChangedOn: true,
  url: true,
  reference: true,
  fileName: true,
  size: true,
} as const

const openPointSelect = {
  id: true,
  workstreamId: true,
  text: true,
  openedOn: true,
  resolvedOn: true,
  resolution: true,
} as const

const noteSelect = { id: true, workstreamId: true, date: true, text: true } as const

// Un lecteur par sorte d'élément : `select` et ordre d'affichage du `02`, l'id du chantier en plus.
const itemReaders: { [E in WorkstreamItemEntity]: ItemReader<E> } = {
  "workstream-task": {
    find: async (id) => {
      const row = await prisma.workstreamTask.findUnique({ where: { id }, select: taskSelect })
      return row && { ...withWorkstream(row), id: workstreamTaskIdSchema.parse(row.id) }
    },
    list: async (workstreamId) => {
      const rows = await prisma.workstreamTask.findMany({
        where: { workstreamId },
        orderBy: { createdAt: "asc" },
        select: taskSelect,
      })
      return rows.map((row) => ({
        ...withWorkstream(row),
        id: workstreamTaskIdSchema.parse(row.id),
      }))
    },
  },
  "workstream-deliverable": {
    find: async (id) => {
      const row = await prisma.workstreamDeliverable.findUnique({
        where: { id },
        select: deliverableSelect,
      })
      return row && { ...withWorkstream(row), id: workstreamDeliverableIdSchema.parse(row.id) }
    },
    list: async (workstreamId) => {
      const rows = await prisma.workstreamDeliverable.findMany({
        where: { workstreamId },
        orderBy: { createdAt: "asc" },
        select: deliverableSelect,
      })
      return rows.map((row) => ({
        ...withWorkstream(row),
        id: workstreamDeliverableIdSchema.parse(row.id),
      }))
    },
  },
  "workstream-open-point": {
    find: async (id) => {
      const row = await prisma.workstreamOpenPoint.findUnique({
        where: { id },
        select: openPointSelect,
      })
      return row && { ...withWorkstream(row), id: workstreamOpenPointIdSchema.parse(row.id) }
    },
    list: async (workstreamId) => {
      const rows = await prisma.workstreamOpenPoint.findMany({
        where: { workstreamId },
        orderBy: openPointOrder,
        select: openPointSelect,
      })
      return rows.map((row) => ({
        ...withWorkstream(row),
        id: workstreamOpenPointIdSchema.parse(row.id),
      }))
    },
  },
  "workstream-note": {
    find: async (id) => {
      const row = await prisma.workstreamNote.findUnique({ where: { id }, select: noteSelect })
      return row && { ...withWorkstream(row), id: workstreamNoteIdSchema.parse(row.id) }
    },
    list: async (workstreamId) => {
      const rows = await prisma.workstreamNote.findMany({
        where: { workstreamId },
        orderBy: noteOrder,
        select: noteSelect,
      })
      return rows.map((row) => ({
        ...withWorkstream(row),
        id: workstreamNoteIdSchema.parse(row.id),
      }))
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
