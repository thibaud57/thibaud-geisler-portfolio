import "server-only"

import type { Route } from "next"

import type { ContractStatus, Prisma, ProjectStatus, WorkMode } from "@/generated/prisma/client"
import { detailHref } from "@/lib/admin/detail-links"
import {
  ADMIN_COMPANIES_PATH,
  ADMIN_OPPORTUNITIES_PATH,
  ADMIN_PROJECTS_PATH,
} from "@/lib/admin/routes"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import {
  compareEngagements,
  engagementPeriod,
  engagementPeriodLines,
  isEngagementOngoing,
  journalState,
  type EngagementPeriod,
  type JournalState,
} from "@/lib/crm/engagements"
import { zonedToday } from "@/lib/date-time"
import {
  companyIdSchema,
  engagementNoteIdSchema,
  opportunityIdSchema,
  type CompanyId,
  type EngagementNoteId,
  type OpportunityId,
} from "@/lib/ids"
import { missionClientOf, missionHrefOf, viaCompanyOf } from "@/lib/missions/missions"
import { prisma } from "@/lib/prisma"
import { journalVersion } from "@/lib/record-version"
import { companyRefSelect } from "@/server/queries/company-ref"
import { toPhaseRow, type PhaseRow } from "@/server/queries/missions"
import { findMissionWorkstreamsForAdmin, type WorkstreamRow } from "@/server/queries/workstreams"

interface EngagementProject {
  readonly id: string
  readonly title: string
  readonly status: ProjectStatus
  readonly href: Route
}

export interface EngagementRow {
  readonly id: OpportunityId
  readonly title: string
  // Le client final, à défaut l'ESN.
  readonly company: {
    readonly id: CompanyId
    readonly name: string
    readonly logoFilename: string | null
  } | null
  // L'ESN, seulement quand un client final passe par elle.
  readonly via: string | null
  readonly contract: ContractStatus | null
  readonly role: string | null
  readonly period: EngagementPeriod
  // La période et sa durée dessous, calculées à `now` : la liste et la fiche n'ont pas à le porter.
  readonly periodLines: StackedLines
  readonly ongoing: boolean
  // `null` : l'engagement n'a pas de journal.
  readonly journal: JournalState | null
  readonly missionHref: Route | null
  readonly projects: readonly EngagementProject[]
  // Ce que la modale « Modifier le journal » préremplit, et la version qu'elle renvoie.
  readonly journalFields: {
    readonly exitRole: string | null
    readonly endMonth: Date | null
    readonly details: string | null
  }
  readonly version: string
}

export interface EngagementNoteItem {
  readonly id: EngagementNoteId
  readonly date: Date
  readonly text: string
}

export interface EngagementFollowUpData {
  readonly phases: readonly PhaseRow[]
  readonly workstreams: readonly WorkstreamRow[]
}

export interface EngagementPageData extends EngagementRow {
  readonly daysPerWeek: number | null
  readonly onSiteDays: number | null
  readonly workMode: WorkMode | null
  readonly startMonth: Date | null
  readonly notes: readonly EngagementNoteItem[]
  // Les phases et les chantiers d'une mission freelance suivie, `null` sans suivi.
  readonly followUp: EngagementFollowUpData | null
  // Seule une mission freelance suivie a des phases, des CRA et des chantiers à compter.
  readonly missionCounts: {
    readonly phases: number
    readonly activityReports: number
    readonly workstreams: number
  } | null
  readonly opportunityHref: Route
  readonly companyHref: Route | null
}

const journalSelect = {
  exitRole: true,
  endMonth: true,
  details: true,
  updatedAt: true,
} as const

const engagementSelect = {
  id: true,
  title: true,
  role: true,
  status: true,
  contract: true,
  startMonth: true,
  durationMonths: true,
  clientId: true,
  intermediaryId: true,
  client: { select: companyRefSelect },
  intermediary: { select: companyRefSelect },
  phases: { select: { startDate: true, endDate: true } },
  journal: { select: journalSelect },
} as const

const noteOrder: Prisma.EngagementNoteOrderByWithRelationInput[] = [
  { date: "desc" },
  { createdAt: "desc" },
]

const toNoteItem = (note: { id: string; date: Date; text: string }): EngagementNoteItem => ({
  ...note,
  id: engagementNoteIdSchema.parse(note.id),
})

const engagementPageSelect = {
  ...engagementSelect,
  workMode: true,
  daysPerWeek: true,
  onSiteDays: true,
  phases: {
    orderBy: { startDate: "asc" },
    select: {
      id: true,
      label: true,
      startDate: true,
      endDate: true,
      dailyRate: true,
      soldDays: true,
      document: { select: { signedAt: true } },
    },
  },
  activityReports: { select: { phaseId: true, workedDays: true } },
  journal: {
    select: {
      ...journalSelect,
      notes: {
        orderBy: noteOrder,
        select: { id: true, date: true, text: true },
      },
    },
  },
  _count: { select: { phases: true, activityReports: true, workstreams: true } },
} as const

type EngagementQueryRow = Prisma.OpportunityGetPayload<{ select: typeof engagementSelect }>

type EngagementPageQueryRow = Prisma.OpportunityGetPayload<{
  select: typeof engagementPageSelect
}>

const ACCEPTED_WHERE = { status: "ACCEPTEE" } as const satisfies Prisma.OpportunityWhereInput

const projectLinkSelect = {
  companyId: true,
  project: { select: { id: true, titleFr: true, status: true } },
} as const

type ProjectLinkRow = Prisma.ClientMetaGetPayload<{ select: typeof projectLinkSelect }>

const partyIdsOf = (row: EngagementQueryRow): string[] =>
  [row.clientId, row.intermediaryId].filter((id) => id !== null)

// Projets clients de toutes les entreprises en une lecture : la liste n'ouvre pas une requête par ligne.
async function readProjectLinks(companyIds: readonly string[]): Promise<ProjectLinkRow[]> {
  if (companyIds.length === 0) return []
  return prisma.clientMeta.findMany({
    where: { companyId: { in: [...companyIds] }, project: { type: "CLIENT" } },
    select: projectLinkSelect,
    orderBy: { project: { titleFr: "asc" } },
  })
}

const toProject = ({ project }: ProjectLinkRow): EngagementProject => ({
  id: project.id,
  title: project.titleFr,
  status: project.status,
  href: detailHref(ADMIN_PROJECTS_PATH, project.id),
})

const toEngagementRow = (
  row: EngagementQueryRow,
  projectLinks: readonly ProjectLinkRow[],
  now: Date,
): EngagementRow => {
  const company = missionClientOf(row)
  const period = engagementPeriod({ ...row, endMonth: row.journal?.endMonth ?? null })
  const partyIds = partyIdsOf(row)
  const ongoing = isEngagementOngoing(period, zonedToday(now))
  return {
    id: opportunityIdSchema.parse(row.id),
    title: row.title,
    company: company && { ...company, id: companyIdSchema.parse(company.id) },
    via: viaCompanyOf(row)?.name ?? null,
    contract: row.contract,
    role: row.role,
    period,
    periodLines: engagementPeriodLines(period, ongoing, now),
    ongoing,
    journal: row.journal && journalState(row.journal.details),
    missionHref: missionHrefOf(row),
    projects: projectLinks.filter((link) => partyIds.includes(link.companyId)).map(toProject),
    journalFields: {
      exitRole: row.journal?.exitRole ?? null,
      endMonth: row.journal?.endMonth ?? null,
      details: row.journal?.details ?? null,
    },
    version: journalVersion(row.journal),
  }
}

// Tous les contrats, tous les engagements : le CDI et l'alternance n'ont pas de suivi, seul le freelance en a un.
export async function findEngagementsForAdmin(now: Date): Promise<EngagementRow[]> {
  const rows = await prisma.opportunity.findMany({
    where: ACCEPTED_WHERE,
    select: engagementSelect,
    orderBy: { createdAt: "asc" },
  })
  const projectLinks = await readProjectLinks([...new Set(rows.flatMap(partyIdsOf))])
  return rows.map((row) => toEngagementRow(row, projectLinks, now)).toSorted(compareEngagements)
}

const toEngagementPage = (
  row: EngagementPageQueryRow,
  projectLinks: readonly ProjectLinkRow[],
  workstreams: readonly WorkstreamRow[] | null,
  now: Date,
): EngagementPageData => {
  const base = toEngagementRow(row, projectLinks, now)
  const company = base.company
  return {
    ...base,
    daysPerWeek: row.daysPerWeek,
    onSiteDays: row.onSiteDays,
    workMode: row.workMode,
    startMonth: row.startMonth,
    notes: (row.journal?.notes ?? []).map(toNoteItem),
    missionCounts: base.missionHref === null ? null : row._count,
    followUp: workstreams && {
      phases: row.phases.map((phase) => toPhaseRow(phase, row.activityReports, zonedToday(now))),
      workstreams,
    },
    opportunityHref: detailHref(ADMIN_OPPORTUNITIES_PATH, row.id),
    companyHref: company && detailHref(ADMIN_COMPANIES_PATH, company.id),
  }
}

// Suivie comme mission : freelance avec une page de suivi et au moins une phase.
const isFollowedUp = (row: EngagementPageQueryRow): boolean =>
  missionHrefOf(row) !== null && row.phases.length > 0

// `null` : opportunité absente ou non acceptée.
export async function findEngagementForAdmin(
  id: OpportunityId,
  now: Date,
): Promise<EngagementPageData | null> {
  const row = await prisma.opportunity.findFirst({
    where: { ...ACCEPTED_WHERE, id },
    select: engagementPageSelect,
  })
  if (row === null) return null
  const [projectLinks, workstreams] = await Promise.all([
    readProjectLinks(partyIdsOf(row)),
    isFollowedUp(row) ? findMissionWorkstreamsForAdmin(id) : null,
  ])
  return toEngagementPage(row, projectLinks, workstreams, now)
}

export async function findEngagementNoteForAdmin(
  id: EngagementNoteId,
): Promise<(EngagementNoteItem & { readonly opportunityId: OpportunityId }) | null> {
  const note = await prisma.engagementNote.findUnique({
    where: { id },
    select: { id: true, date: true, text: true, opportunityId: true },
  })
  return (
    note && { ...toNoteItem(note), opportunityId: opportunityIdSchema.parse(note.opportunityId) }
  )
}

export async function findEngagementNotesForAdmin(
  opportunityId: OpportunityId,
): Promise<EngagementNoteItem[]> {
  const notes = await prisma.engagementNote.findMany({
    where: { opportunityId },
    orderBy: noteOrder,
    select: { id: true, date: true, text: true },
  })
  return notes.map(toNoteItem)
}

interface EngagementJournalDeletionFacts {
  readonly label: string
  readonly exitRole: boolean
  readonly endMonth: boolean
  readonly written: boolean
  readonly noteCount: number
}

// Lu hors du statut de l'opportunité : un journal resté hors du statut accepté se supprime aussi. `null` : pas de journal.
export async function findEngagementJournalDeletionFacts(
  id: OpportunityId,
): Promise<EngagementJournalDeletionFacts | null> {
  const row = await prisma.opportunity.findUnique({
    where: { id },
    select: {
      title: true,
      journal: {
        select: {
          exitRole: true,
          endMonth: true,
          details: true,
          _count: { select: { notes: true } },
        },
      },
    },
  })
  if (!row?.journal) return null
  const { journal } = row
  return {
    label: row.title,
    exitRole: journal.exitRole !== null,
    endMonth: journal.endMonth !== null,
    written: journalState(journal.details) === "written",
    noteCount: journal._count.notes,
  }
}
