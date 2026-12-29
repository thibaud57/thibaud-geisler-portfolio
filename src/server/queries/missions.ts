import "server-only"

import type {
  CompanyToolKind,
  ContractDocumentKind,
  Prisma,
  WorkMode,
} from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { totalHtCents } from "@/lib/comptabilite/invoice-amounts"
import {
  invoiceNumberRank,
  isInvoiceOfReport,
  isReportToInvoice,
} from "@/lib/comptabilite/invoices"
import { personDisplayName } from "@/lib/crm/persons"
import { zonedToday } from "@/lib/date-time"
import type { ForecastPhase } from "@/lib/finances/forecast"
import {
  activityReportDocumentIdSchema,
  activityReportIdSchema,
  companyIdSchema,
  companyToolIdSchema,
  contractDocumentIdSchema,
  invoiceIdSchema,
  missionPhaseIdSchema,
  opportunityIdSchema,
  personIdSchema,
  type ActivityReportDocumentId,
  type ActivityReportId,
  type CompanyId,
  type CompanyToolId,
  type ContractDocumentId,
  type InvoiceId,
  type MissionPhaseId,
  type OpportunityId,
  type PersonId,
} from "@/lib/ids"
import {
  expectedToolsFor,
  missingTools,
  recipientCandidateCompanyIds,
} from "@/lib/missions/activity-reports"
import type { HomeMission } from "@/lib/missions/home"
import {
  isMissionOngoing,
  MISSION_OPPORTUNITY_WHERE,
  missionClientIdOf,
  missionClientOf,
  missionTrackingCompanyIdOf,
  type MissionCompany,
} from "@/lib/missions/missions"
import { viaLabel } from "@/lib/missions/mission-view"
import type { MissionEntity, MissionRecordLocation } from "@/lib/missions/record-links"
import {
  consumedDays,
  phaseAmount,
  phaseStatus,
  type PhasePeriod,
  type PhaseStatus,
} from "@/lib/missions/phases"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import { recipientCandidatesWhere } from "@/server/missions/activity-reports"
import { companyRefSelect } from "@/server/queries/company-ref"
import { personNameOrder, personOptionSelect, personRefSelect } from "@/server/queries/persons"

export interface ClientMissionDocument {
  readonly id: ContractDocumentId
  readonly companyId: CompanyId
  readonly companyName: string
  readonly kind: ContractDocumentKind
  readonly reference: string | null
  readonly signedAt: Date | null
  readonly fileKey: string | null
  readonly fileName: string | null
  readonly createdAt: Date
  readonly version: string
}

// Ce qu'une phase montre en lecture, sur la page Mission comme sur la fiche d'une expérience.
export interface PhaseRow {
  readonly id: MissionPhaseId
  readonly label: string
  readonly startDate: Date
  readonly endDate: Date
  readonly dailyRate: number
  readonly soldDays: number
  readonly amount: number
  readonly consumedDays: number
  readonly status: PhaseStatus
}

type PhaseRowSource = Omit<PhaseRow, "id" | "amount" | "consumedDays" | "status"> & {
  readonly id: string
  readonly document: { readonly signedAt: Date | null } | null
}

interface MissionInvoiceRef {
  readonly id: InvoiceId
  readonly number: string
}

export interface ClientMissionPhase extends PhaseRow {
  readonly contractor: MissionCompany
  readonly document: {
    readonly id: ContractDocumentId
    readonly kind: ContractDocumentKind
    readonly reference: string | null
    readonly signedAt: Date | null
    readonly fileKey: string | null
    readonly fileName: string | null
  } | null
  readonly invoices: readonly MissionInvoiceRef[]
  readonly version: string
}

interface ExpectedTool {
  readonly id: CompanyToolId
  readonly name: string
  readonly kind: CompanyToolKind
  readonly companyId: CompanyId
  readonly companyName: string
}

export interface ClientMissionReport {
  readonly id: ActivityReportId
  readonly month: Date
  readonly phaseId: MissionPhaseId
  readonly workedDays: number
  readonly sentAt: Date | null
  readonly content: string | null
  readonly version: string
  readonly invoice: MissionInvoiceRef | null
  readonly toInvoice: boolean
  // Une personne sortie de ses entreprises reste destinataire d'un CRA déjà établi, sans entreprise à afficher.
  readonly recipients: readonly {
    readonly id: PersonId
    readonly name: string
    readonly companyName: string | null
    // Une personne opposée reste destinataire d'un CRA déjà envoyé : les outils des agents ne la connaissent que par son id.
    readonly optedOut: boolean
    // La personne telle que `PersonLink` la rend : sans rôle Lead ni Contact, son nom reste en texte.
    readonly link: RecipientRow
  }[]
  readonly documents: readonly {
    readonly id: ActivityReportDocumentId
    readonly toolId: CompanyToolId | null
    readonly toolName: string
    readonly fileKey: string
    readonly fileName: string
    readonly size: number
  }[]
  readonly expectedTools: readonly ExpectedTool[]
}

export interface ClientMission {
  readonly id: OpportunityId
  readonly title: string
  readonly role: string | null
  readonly dailyRate: number | null
  readonly workMode: WorkMode | null
  readonly daysPerWeek: number | null
  readonly onSiteDays: number | null
  readonly startMonth: Date | null
  readonly durationMonths: number | null
  readonly client: MissionCompany | null
  readonly intermediary: MissionCompany | null
  readonly ongoing: boolean
  readonly companyIds: readonly string[]
  readonly phases: readonly ClientMissionPhase[]
  readonly documents: readonly ClientMissionDocument[]
  readonly activityReports: readonly ClientMissionReport[]
  readonly expectedTools: readonly ExpectedTool[]
  // Somme HT des factures de la mission, `null` tant qu'elle n'en a aucune.
  readonly billedHtCents: number | null
}

// Ses rôles et le logo de son entreprise : le détail d'un CRA rend chaque destinataire en lien vers sa fiche.
const recipientSelect = {
  ...personRefSelect,
  company: { select: { name: true, logoFilename: true } },
} as const

type RecipientRow = Prisma.PersonGetPayload<{ select: typeof recipientSelect }>

// Un candidat ne sert qu'au sélecteur du formulaire : ni rôles ni logo.
const recipientCandidateSelect = { ...personOptionSelect, optedOutAt: true } as const

export type RecipientCandidate = Omit<ClientMissionReport["recipients"][number], "link">

const missionSelect = {
  id: true,
  title: true,
  role: true,
  status: true,
  dailyRate: true,
  workMode: true,
  daysPerWeek: true,
  onSiteDays: true,
  startMonth: true,
  durationMonths: true,
  clientId: true,
  intermediaryId: true,
  client: { select: companyRefSelect },
  intermediary: { select: companyRefSelect },
  phases: {
    orderBy: { startDate: "asc" },
    select: {
      id: true,
      label: true,
      startDate: true,
      endDate: true,
      dailyRate: true,
      soldDays: true,
      updatedAt: true,
      contractor: { select: companyRefSelect },
      document: {
        select: {
          id: true,
          kind: true,
          reference: true,
          signedAt: true,
          fileKey: true,
          fileName: true,
        },
      },
    },
  },
  activityReports: {
    orderBy: { month: "desc" },
    select: {
      id: true,
      month: true,
      phaseId: true,
      workedDays: true,
      sentAt: true,
      content: true,
      updatedAt: true,
      phase: { select: { contractorId: true } },
      recipients: { orderBy: personNameOrder, select: recipientSelect },
      documents: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          toolId: true,
          toolName: true,
          fileKey: true,
          fileName: true,
          size: true,
        },
      },
    },
  },
  invoices: {
    select: {
      id: true,
      number: true,
      month: true,
      phaseId: true,
      unit: true,
      quantity: true,
      dailyRate: true,
    },
  },
} as const

type MissionQueryRow = Prisma.OpportunityGetPayload<{ select: typeof missionSelect }>

const contractDocumentSelect = {
  id: true,
  companyId: true,
  kind: true,
  reference: true,
  signedAt: true,
  fileKey: true,
  fileName: true,
  createdAt: true,
  updatedAt: true,
  company: { select: { name: true } },
} as const

type ContractDocumentRow = Prisma.ContractDocumentGetPayload<{
  select: typeof contractDocumentSelect
}>

const companyToolSelect = {
  id: true,
  name: true,
  kind: true,
  companyId: true,
  company: { select: { name: true } },
} as const

type CompanyToolRow = Prisma.CompanyToolGetPayload<{ select: typeof companyToolSelect }>

// Entreprises d'une mission : même ensemble pour ses pièces, ses outils et ses destinataires.
const missionCompanyIds = (mission: MissionQueryRow): string[] =>
  recipientCandidateCompanyIds({
    clientId: mission.clientId,
    intermediaryId: mission.intermediaryId,
    contractorIds: mission.phases.map((phase) => phase.contractor.id),
  })

const toCompanyRef = (company: {
  id: string
  name: string
  logoFilename: string | null
}): MissionCompany => ({
  id: companyIdSchema.parse(company.id),
  name: company.name,
  logoFilename: company.logoFilename,
})

const toMissionDocument = (row: ContractDocumentRow): ClientMissionDocument => ({
  id: contractDocumentIdSchema.parse(row.id),
  companyId: companyIdSchema.parse(row.companyId),
  companyName: row.company.name,
  kind: row.kind,
  reference: row.reference,
  signedAt: row.signedAt,
  fileKey: row.fileKey,
  fileName: row.fileName,
  createdAt: row.createdAt,
  version: recordVersion([row.updatedAt]),
})

const toRecipientCandidate = (
  person: Prisma.PersonGetPayload<{ select: typeof recipientCandidateSelect }>,
): RecipientCandidate => ({
  id: personIdSchema.parse(person.id),
  name: personDisplayName(person),
  companyName: person.company?.name ?? null,
  optedOut: person.optedOutAt !== null,
})

const toRecipient = (person: RecipientRow): ClientMissionReport["recipients"][number] => ({
  id: personIdSchema.parse(person.id),
  name: personDisplayName(person),
  companyName: person.company?.name ?? null,
  optedOut: person.optedOutAt !== null,
  link: person,
})

const toExpectedTool = (row: CompanyToolRow): ExpectedTool => ({
  id: companyToolIdSchema.parse(row.id),
  name: row.name,
  kind: row.kind,
  companyId: companyIdSchema.parse(row.companyId),
  companyName: row.company.name,
})

const toPhaseRow = (
  row: PhaseRowSource,
  reports: readonly { readonly phaseId: string; readonly workedDays: number }[],
  today: Date,
): PhaseRow => ({
  id: missionPhaseIdSchema.parse(row.id),
  label: row.label,
  startDate: row.startDate,
  endDate: row.endDate,
  dailyRate: row.dailyRate,
  soldDays: row.soldDays,
  amount: phaseAmount(row),
  consumedDays: consumedDays(reports.filter((report) => report.phaseId === row.id)),
  status: phaseStatus(row, today),
})

const toInvoiceRef = (invoice: { id: string; number: string }): MissionInvoiceRef => ({
  id: invoiceIdSchema.parse(invoice.id),
  number: invoice.number,
})

const toMissionPhase = (
  row: MissionQueryRow["phases"][number],
  mission: MissionQueryRow,
  today: Date,
): ClientMissionPhase => ({
  ...toPhaseRow(row, mission.activityReports, today),
  invoices: mission.invoices
    .filter((invoice) => invoice.phaseId === row.id)
    .toSorted((a, b) => (invoiceNumberRank(a.number) ?? 0) - (invoiceNumberRank(b.number) ?? 0))
    .map(toInvoiceRef),
  contractor: toCompanyRef(row.contractor),
  document: row.document && {
    ...row.document,
    id: contractDocumentIdSchema.parse(row.document.id),
  },
  version: recordVersion([row.updatedAt]),
})

const expectedToolsOf = (
  tools: readonly CompanyToolRow[],
  mission: MissionQueryRow,
  contractorIds: readonly string[],
): ExpectedTool[] =>
  expectedToolsFor(tools, missionClientIdOf(mission), contractorIds).map(toExpectedTool)

// Outils attendus d'un CRA : ceux du client de la mission, puis ceux du cocontractant de sa phase.
const toMissionReport = (
  row: MissionQueryRow["activityReports"][number],
  mission: MissionQueryRow,
  tools: readonly CompanyToolRow[],
  today: Date,
): ClientMissionReport => {
  const invoice = mission.invoices.find((candidate) => isInvoiceOfReport(candidate, row))
  return {
    id: activityReportIdSchema.parse(row.id),
    month: row.month,
    phaseId: missionPhaseIdSchema.parse(row.phaseId),
    workedDays: row.workedDays,
    sentAt: row.sentAt,
    content: row.content,
    version: recordVersion([row.updatedAt]),
    invoice: invoice ? toInvoiceRef(invoice) : null,
    toInvoice: isReportToInvoice(row, invoice !== undefined, today),
    recipients: row.recipients.map(toRecipient),
    documents: row.documents.map((document) => ({
      ...document,
      id: activityReportDocumentIdSchema.parse(document.id),
      toolId: document.toolId === null ? null : companyToolIdSchema.parse(document.toolId),
    })),
    expectedTools: expectedToolsOf(tools, mission, [row.phase.contractorId]),
  }
}

const toClientMission = (
  row: MissionQueryRow,
  documents: readonly ContractDocumentRow[],
  tools: readonly CompanyToolRow[],
  today: Date,
): ClientMission => {
  const companyIds = missionCompanyIds(row)
  return {
    id: opportunityIdSchema.parse(row.id),
    title: row.title,
    role: row.role,
    dailyRate: row.dailyRate,
    workMode: row.workMode,
    daysPerWeek: row.daysPerWeek,
    onSiteDays: row.onSiteDays,
    startMonth: row.startMonth,
    durationMonths: row.durationMonths,
    client: row.client && toCompanyRef(row.client),
    intermediary: row.intermediary && toCompanyRef(row.intermediary),
    ongoing: isMissionOngoing(row, today),
    companyIds,
    phases: row.phases.map((phase) => toMissionPhase(phase, row, today)),
    documents: documents
      .filter((document) => companyIds.includes(document.companyId))
      .map(toMissionDocument),
    activityReports: row.activityReports.map((report) =>
      toMissionReport(report, row, tools, today),
    ),
    expectedTools: expectedToolsOf(
      tools,
      row,
      row.phases.map((phase) => phase.contractor.id),
    ),
    billedHtCents: totalHtCents(row.invoices),
  }
}

// Une opportunité acceptée sans client ni intermédiaire n'a pas de client de mission : elle ne compte pour aucun client actif.
const missionWithClientWhere = {
  ...MISSION_OPPORTUNITY_WHERE,
  OR: [{ clientId: { not: null } }, { intermediaryId: { not: null } }],
} satisfies Prisma.OpportunityWhereInput

const activeClientSelect = { select: { ...companyRefSelect, slug: true } } as const

export async function findActiveClientsForAdmin(
  now: Date,
): Promise<(MissionCompany & { readonly slug: string })[]> {
  const today = zonedToday(now)
  const missions = await prisma.opportunity.findMany({
    where: missionWithClientWhere,
    select: {
      status: true,
      startMonth: true,
      durationMonths: true,
      client: activeClientSelect,
      intermediary: activeClientSelect,
      phases: { select: { startDate: true, endDate: true } },
    },
  })
  const clients = missions
    .filter((mission) => isMissionOngoing(mission, today))
    .flatMap((mission) => missionClientOf(mission) ?? [])
  return [...new Map(clients.map((client) => [client.id, client])).values()]
    .toSorted((a, b) => a.name.localeCompare(b.name, "fr"))
    .map((client) => ({ ...client, id: companyIdSchema.parse(client.id) }))
}

// Pièces et outils lus en une fois pour toutes les missions.
async function readMissions(
  where: Prisma.OpportunityWhereInput,
  orderBy: Prisma.OpportunityOrderByWithRelationInput[],
  today: Date,
): Promise<ClientMission[]> {
  const missions = await prisma.opportunity.findMany({ where, select: missionSelect, orderBy })
  const companyIds = [...new Set(missions.flatMap(missionCompanyIds))]

  const [documents, tools] = await Promise.all([
    prisma.contractDocument.findMany({
      where: { companyId: { in: companyIds } },
      select: contractDocumentSelect,
      orderBy: [{ company: { name: "asc" } }, { createdAt: "asc" }],
    }),
    prisma.companyTool.findMany({
      where: { companyId: { in: companyIds } },
      select: companyToolSelect,
      orderBy: { position: "asc" },
    }),
  ])
  return missions.map((mission) => toClientMission(mission, documents, tools, today))
}

// Le client d'une mission est son client, à défaut son intermédiaire (`missionClientIdOf`).
export function findClientMissionsForAdmin(
  companyId: CompanyId,
  now: Date,
): Promise<ClientMission[]> {
  return readMissions(
    {
      ...MISSION_OPPORTUNITY_WHERE,
      OR: [{ clientId: companyId }, { clientId: null, intermediaryId: companyId }],
    },
    [{ startMonth: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    zonedToday(now),
  )
}

export interface MissionRow {
  readonly id: OpportunityId
  readonly title: string
  readonly client: { readonly id: CompanyId; readonly name: string } | null
  readonly intermediary: { readonly id: CompanyId; readonly name: string } | null
  readonly startMonth: Date | null
  readonly durationMonths: number | null
  readonly ongoing: boolean
}

const companyNameRef = { select: { id: true, name: true } } as const

const toNameRef = (company: { id: string; name: string } | null) =>
  company && { id: companyIdSchema.parse(company.id), name: company.name }

// Les missions des agents : triées par nom de leur entreprise affichée, puis par titre.
export async function findMissionRowsForAdmin(now: Date): Promise<MissionRow[]> {
  const today = zonedToday(now)
  const rows = await prisma.opportunity.findMany({
    where: missionWithClientWhere,
    select: {
      id: true,
      title: true,
      status: true,
      startMonth: true,
      durationMonths: true,
      client: companyNameRef,
      intermediary: companyNameRef,
      phases: { select: { startDate: true, endDate: true } },
    },
  })
  const displayName = (row: {
    client: { name: string } | null
    intermediary: { name: string } | null
  }) => missionClientOf(row)?.name ?? ""
  return rows
    .toSorted(
      (a, b) =>
        displayName(a).localeCompare(displayName(b), "fr") || a.title.localeCompare(b.title, "fr"),
    )
    .map((row) => ({
      id: opportunityIdSchema.parse(row.id),
      title: row.title,
      client: toNameRef(row.client),
      intermediary: toNameRef(row.intermediary),
      startMonth: row.startMonth,
      durationMonths: row.durationMonths,
      ongoing: isMissionOngoing(row, today),
    }))
}

// `null` : opportunité absente, non acceptée, ou sans client ni intermédiaire.
export async function findMissionForAdmin(
  opportunityId: OpportunityId,
  now: Date,
): Promise<ClientMission | null> {
  const [mission] = await readMissions(
    { ...missionWithClientWhere, id: opportunityId },
    [{ createdAt: "asc" }],
    zonedToday(now),
  )
  return mission ?? null
}

export async function findMissionPhaseForAdmin(
  id: MissionPhaseId,
  now: Date,
): Promise<(ClientMissionPhase & { readonly opportunityId: OpportunityId }) | null> {
  const [mission] = await readMissions(
    { ...missionWithClientWhere, phases: { some: { id } } },
    [{ createdAt: "asc" }],
    zonedToday(now),
  )
  const phase = mission?.phases.find((candidate) => candidate.id === id)
  return mission && phase ? { ...phase, opportunityId: mission.id } : null
}

export async function findMissionReportForAdmin(
  id: ActivityReportId,
  now: Date,
): Promise<(ClientMissionReport & { readonly opportunityId: OpportunityId }) | null> {
  const [mission] = await readMissions(
    { ...missionWithClientWhere, activityReports: { some: { id } } },
    [{ createdAt: "asc" }],
    zonedToday(now),
  )
  const report = mission?.activityReports.find((candidate) => candidate.id === id)
  return mission && report ? { ...report, opportunityId: mission.id } : null
}

export async function isActivityReportSent(id: ActivityReportId): Promise<boolean> {
  const report = await prisma.activityReport.findUnique({ where: { id }, select: { sentAt: true } })
  return report !== null && report.sentAt !== null
}

const homeMissionSelect = {
  id: true,
  title: true,
  role: true,
  status: true,
  workMode: true,
  daysPerWeek: true,
  startMonth: true,
  durationMonths: true,
  clientId: true,
  intermediaryId: true,
  client: { select: companyRefSelect },
  intermediary: { select: companyRefSelect },
  phases: {
    orderBy: { startDate: "asc" },
    select: { id: true, label: true, startDate: true, endDate: true, soldDays: true },
  },
  activityReports: {
    orderBy: { month: "asc" },
    select: {
      month: true,
      phaseId: true,
      workedDays: true,
      sentAt: true,
      phase: { select: { contractorId: true } },
      documents: { select: { toolId: true } },
    },
  },
  workstreams: {
    select: {
      status: true,
      _count: { select: { openPoints: { where: { resolvedOn: null } } } },
    },
  },
} as const

type HomeMissionRow = Prisma.OpportunityGetPayload<{ select: typeof homeMissionSelect }>

// Le filtre de la lecture garantit un client ou un intermédiaire : l'entreprise affichée existe toujours.
const toHomeMission = (
  row: HomeMissionRow,
  tools: readonly { id: string; companyId: string }[],
  today: Date,
): HomeMission => {
  const company = missionClientOf(row)
  if (company === null) throw new Error(`Mission ${row.id} sans client ni intermédiaire`)
  return {
    opportunityId: opportunityIdSchema.parse(row.id),
    title: row.title,
    role: row.role,
    daysPerWeek: row.daysPerWeek,
    workMode: row.workMode,
    ongoing: isMissionOngoing(row, today),
    company: toCompanyRef(company),
    via: viaLabel(row),
    phases: row.phases.map((phase) => ({
      ...phase,
      id: missionPhaseIdSchema.parse(phase.id),
      consumedDays: consumedDays(row.activityReports.filter((r) => r.phaseId === phase.id)),
    })),
    inProgressWorkstreams: row.workstreams.filter((w) => w.status === "EN_COURS").length,
    openPoints: row.workstreams.reduce((total, w) => total + w._count.openPoints, 0),
    reports: row.activityReports.map((report) => ({
      month: report.month,
      sentAt: report.sentAt,
      missing: missingTools(
        expectedToolsFor(tools, company.id, [report.phase.contractorId]),
        report.documents,
      ).length,
    })),
  }
}

// Missions en cours ou non : l'agenda garde l'historique des terminées. Outils lus en entier, en parallèle : la table
// est petite en usage mono-utilisateur, `expectedToolsFor` filtre par entreprise.
export async function findHomeMissionsForAdmin(now: Date): Promise<HomeMission[]> {
  const today = zonedToday(now)
  const [missions, tools] = await Promise.all([
    prisma.opportunity.findMany({
      where: missionWithClientWhere,
      select: homeMissionSelect,
      orderBy: { createdAt: "asc" },
    }),
    prisma.companyTool.findMany({ select: { id: true, companyId: true } }),
  ])
  return missions
    .map((mission) => toHomeMission(mission, tools, today))
    .sort((a, b) => a.company.name.localeCompare(b.company.name, "fr"))
}

// Signées ou non : le prévisionnel projette tout ce que les missions prévoient.
export async function findForecastPhasesForAdmin(): Promise<readonly ForecastPhase[]> {
  const rows = await prisma.missionPhase.findMany({
    where: { opportunity: MISSION_OPPORTUNITY_WHERE },
    select: {
      startDate: true,
      endDate: true,
      dailyRate: true,
      soldDays: true,
      contractor: { select: companyRefSelect },
      opportunity: {
        select: {
          id: true,
          client: { select: companyRefSelect },
          intermediary: { select: companyRefSelect },
        },
      },
    },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
  })
  return rows.map(({ opportunity, contractor, ...phase }) => ({
    ...phase,
    missionId: opportunityIdSchema.parse(opportunity.id),
    client: missionClientOf(opportunity) ?? contractor,
  }))
}

// La règle des candidats vit avec l'écriture des destinataires : une règle recopiée ici proposerait des personnes que l'écriture refuse.
export async function findRecipientCandidatesForAdmin(
  opportunityId: OpportunityId,
): Promise<RecipientCandidate[]> {
  const where = await recipientCandidatesWhere(prisma, opportunityId)
  if (!where) return []

  const people = await prisma.person.findMany({
    where,
    select: recipientCandidateSelect,
    orderBy: personNameOrder,
  })
  return people.map(toRecipientCandidate)
}

// Toutes les pièces, filtrées par cocontractant dans le formulaire de phase : le volume d'un usage mono-utilisateur le permet.
export async function findContractDocumentOptionsForAdmin(): Promise<ClientMissionDocument[]> {
  const documents = await prisma.contractDocument.findMany({
    select: contractDocumentSelect,
    orderBy: { createdAt: "asc" },
  })
  return documents.map(toMissionDocument)
}

export async function findMissionClientForAdmin(
  companyId: CompanyId,
): Promise<MissionCompany | null> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: companyRefSelect,
  })
  return company && { ...company, id: companyIdSchema.parse(company.id) }
}

export async function findContractDocumentForAdmin(
  id: ContractDocumentId,
): Promise<ClientMissionDocument | null> {
  const row = await prisma.contractDocument.findUnique({
    where: { id },
    select: contractDocumentSelect,
  })
  return row && toMissionDocument(row)
}

// Chaque entité remonte à son opportunité par son propre `select` : les éléments passent par leur chantier.
const opportunityPartiesSelect = {
  id: true,
  status: true,
  contract: true,
  clientId: true,
  intermediaryId: true,
} as const

const parentOpportunity = { select: opportunityPartiesSelect } as const

const viaWorkstream = {
  select: { workstream: { select: { id: true, opportunity: parentOpportunity } } },
} as const

type OpportunityParties = Prisma.OpportunityGetPayload<{ select: typeof opportunityPartiesSelect }>

interface RecordParents {
  readonly opportunity: OpportunityParties | null
  readonly tab: MissionRecordLocation["tab"]
  readonly detailId: string | null
}

const onWorkstream = (
  child: { workstream: { id: string; opportunity: OpportunityParties } } | null,
): RecordParents => ({
  opportunity: child?.workstream.opportunity ?? null,
  tab: "mission",
  detailId: child?.workstream.id ?? null,
})

// Une pièce appartient à une entreprise : la mission de sa phase la plus récente, à défaut la dernière mission de l'entreprise.
async function readDocumentOpportunity(id: string): Promise<OpportunityParties | null> {
  const document = await prisma.contractDocument.findUnique({
    where: { id },
    select: {
      companyId: true,
      phases: {
        orderBy: { startDate: "desc" },
        take: 1,
        select: { opportunity: parentOpportunity },
      },
    },
  })
  if (!document) return null

  const { companyId, phases } = document
  return (
    phases[0]?.opportunity ??
    prisma.opportunity.findFirst({
      where: {
        ...MISSION_OPPORTUNITY_WHERE,
        OR: [
          { clientId: companyId },
          { intermediaryId: companyId },
          { phases: { some: { contractorId: companyId } } },
        ],
      },
      orderBy: { startMonth: { sort: "desc", nulls: "last" } },
      select: opportunityPartiesSelect,
    })
  )
}

async function readRecordParents(entity: MissionEntity, id: string): Promise<RecordParents> {
  switch (entity) {
    case "mission":
      return {
        opportunity: await prisma.opportunity.findUnique({
          where: { id },
          select: opportunityPartiesSelect,
        }),
        tab: "mission",
        detailId: null,
      }
    case "phase": {
      const phase = await prisma.missionPhase.findUnique({
        where: { id },
        select: { opportunity: parentOpportunity },
      })
      return { opportunity: phase?.opportunity ?? null, tab: "mission", detailId: null }
    }
    case "contract-document":
      return { opportunity: await readDocumentOpportunity(id), tab: "mission", detailId: null }
    case "activity-report": {
      const report = await prisma.activityReport.findUnique({
        where: { id },
        select: { id: true, opportunity: parentOpportunity },
      })
      return {
        opportunity: report?.opportunity ?? null,
        tab: "reports",
        detailId: report?.id ?? null,
      }
    }
    case "workstream": {
      const workstream = await prisma.workstream.findUnique({
        where: { id },
        select: { id: true, opportunity: parentOpportunity },
      })
      return onWorkstream(workstream && { workstream })
    }
    case "workstream-task":
      return onWorkstream(
        await prisma.workstreamTask.findUnique({ where: { id }, ...viaWorkstream }),
      )
    case "workstream-epic":
      return onWorkstream(
        await prisma.workstreamEpic.findUnique({ where: { id }, ...viaWorkstream }),
      )
    case "workstream-open-point":
      return onWorkstream(
        await prisma.workstreamOpenPoint.findUnique({ where: { id }, ...viaWorkstream }),
      )
    case "workstream-note":
      return onWorkstream(
        await prisma.workstreamNote.findUnique({ where: { id }, ...viaWorkstream }),
      )
    default:
      return assertNever(entity)
  }
}

// `null` : fiche absente, ou opportunité sans page de suivi (pas une mission, ou sans client ni intermédiaire). Une phase et une pièce n'ont pas d'adresse : on ouvre leur mission.
export async function findMissionRecordLocation(
  entity: MissionEntity,
  id: string,
): Promise<MissionRecordLocation | null> {
  const { opportunity, tab, detailId } = await readRecordParents(entity, id)
  if (!opportunity) return null
  const companyId = missionTrackingCompanyIdOf(opportunity)
  return companyId === null
    ? null
    : {
        companyId: companyIdSchema.parse(companyId),
        opportunityId: opportunityIdSchema.parse(opportunity.id),
        tab,
        detailId,
      }
}

// Ce qui assure les mois à venir : les phases dont la pièce est signée, toutes missions confondues.
export async function findSignedPhasePeriodsForAdmin(): Promise<readonly PhasePeriod[]> {
  return prisma.missionPhase.findMany({
    where: { document: { signedAt: { not: null } }, opportunity: MISSION_OPPORTUNITY_WHERE },
    select: { startDate: true, endDate: true },
    orderBy: { startDate: "asc" },
  })
}
