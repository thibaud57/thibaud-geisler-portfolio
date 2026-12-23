import "server-only"

import type {
  DevCardOrigin,
  DevCardPriority,
  DevCardStatus,
  DevCardType,
  Prisma,
} from "@/generated/prisma/client"
import { compareDevCards } from "@/lib/dev/dev-cards"
import { devCardIdSchema, devProjectIdSchema, type DevCardId, type DevProjectId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"

export interface DevCardRow {
  readonly id: DevCardId
  readonly number: number
  readonly title: string
  readonly type: DevCardType
  readonly priority: DevCardPriority
  readonly status: DevCardStatus
  readonly origin: DevCardOrigin
  readonly subproject: string | null
  readonly sentryIssue: string | null
  readonly notes: string | null
  readonly project: {
    readonly id: DevProjectId
    readonly name: string
    readonly repo: string | null
  }
  readonly updatedAt: Date
  readonly version: string
}

export interface DevCardFilters {
  readonly projectId?: DevProjectId
  readonly status?: DevCardStatus
  readonly type?: DevCardType
  // Tout sauf `FAIT`.
  readonly open?: boolean
}

const devCardSelect = {
  id: true,
  number: true,
  title: true,
  type: true,
  priority: true,
  status: true,
  origin: true,
  subproject: true,
  sentryIssue: true,
  notes: true,
  updatedAt: true,
  project: { select: { id: true, name: true, repo: true } },
} as const satisfies Prisma.DevCardSelect

type DevCardQueryRow = Prisma.DevCardGetPayload<{ select: typeof devCardSelect }>

const toDevCardRow = ({ id, project, ...row }: DevCardQueryRow): DevCardRow => ({
  ...row,
  id: devCardIdSchema.parse(id),
  project: { ...project, id: devProjectIdSchema.parse(project.id) },
  version: recordVersion([row.updatedAt]),
})

export async function findDevCards({ projectId, status, type, open }: DevCardFilters = {}): Promise<
  DevCardRow[]
> {
  const rows = await prisma.devCard.findMany({
    where: { projectId, type, status: { equals: status, not: open ? "FAIT" : undefined } },
    select: devCardSelect,
    // Départage les ex æquo du tri : sans lui, deux pages pourraient répéter une carte.
    orderBy: { number: "asc" },
  })
  return rows.map(toDevCardRow).toSorted(compareDevCards)
}

export async function findDevCard(id: DevCardId): Promise<DevCardRow | null> {
  const row = await prisma.devCard.findUnique({ where: { id }, select: devCardSelect })
  return row && toDevCardRow(row)
}

export function countDevCards(projectId: DevProjectId): Promise<number> {
  return prisma.devCard.count({ where: { projectId } })
}
