import "server-only"

import type {
  LeadChannel,
  LeadInterest,
  LeadOrigin,
  LeadStatus,
  Prisma,
} from "@/generated/prisma/client"
import { personIdSchema, type CompanyId, type PersonId } from "@/lib/ids"
import { pointsOf, type QualificationPoints } from "@/lib/crm/lead-qualification"
import { OPTED_OUT_HIT_LABEL } from "@/lib/crm/opted-out-label"
import { lastContactAtOf } from "@/lib/crm/person-last-contact"
import { isRetentionOver, retentionEndOf } from "@/lib/crm/person-retention"
import {
  HELD_CALL_WHERE,
  isPlannedCall,
  plannedCallWhere,
} from "@/lib/crm/prospecting-action-status"
import { zonedDayStartOf } from "@/lib/date-time"
import { prisma } from "@/lib/prisma"
import { leadVersion, withVersion } from "@/lib/record-version"
import type { SignalItem } from "@/lib/crm/signals"
import { companyRefSelect } from "@/server/queries/company-ref"
import { orderedInterviewSelect } from "@/server/queries/interviews"
import { type OpportunitySummary, opportunitySummarySelect } from "@/server/queries/opportunities"
import {
  flattenPerson,
  type FlatPerson,
  type PageQuery,
  personNameOrder,
  personRowSelect,
  toPersonRow,
} from "@/server/queries/persons"
import { signalsInclude } from "@/server/queries/signals"

const adminLeadInclude = {
  person: {
    include: {
      company: { select: companyRefSelect },
      referredOpportunities: {
        select: opportunitySummarySelect,
        orderBy: { updatedAt: "desc" },
      },
      contact: { select: { personId: true } },
      prospectingActions: {
        select: { channel: true, status: true, occurredAt: true, respondedAt: true },
      },
      interviews: {
        select: {
          id: true,
          type: true,
          status: true,
          outcome: true,
          scheduledAt: true,
          createdAt: true,
          opportunity: {
            select: {
              id: true,
              title: true,
              interviews: { select: orderedInterviewSelect },
            },
          },
        },
        orderBy: { scheduledAt: "desc" },
      },
      signals: signalsInclude,
      _count: { select: { prospectingActions: true } },
    },
  },
} as const

type LeadWithPerson = Prisma.LeadGetPayload<{ include: typeof adminLeadInclude }>

// Une relation ne se sélectionne qu'une fois : les réponses, les calls tenus (dernier contact) et les calls planifiés (RDV planifié) partagent cette lecture, que `toAdminLead` trie en mémoire.
function adminLeadIncludeAt(now: Date) {
  const { person } = adminLeadInclude
  return {
    person: {
      include: {
        ...person.include,
        prospectingActions: {
          ...person.include.prospectingActions,
          where: {
            OR: [
              { respondedAt: { not: null } },
              HELD_CALL_WHERE,
              plannedCallWhere(zonedDayStartOf(now)),
            ],
          },
        },
      },
    },
  } satisfies Prisma.LeadInclude
}

export type AdminLead = FlatPerson &
  QualificationPoints & {
    id: string
    optedOutAt: Date | null
    exchangesErasedAt: Date | null
    plannedCalls: readonly { occurredAt: Date }[]
    // Traitement 7 (registre) : point de départ des 3 ans de conservation, avec la date de création du rôle.
    lastContactAt: Date | null
    origin: LeadOrigin
    status: LeadStatus
    interest: LeadInterest | null
    channel: LeadChannel | null
    score: number | null
    createdAt: Date
    // `leadVersion` : le formulaire la relit à l'ouverture pour refuser un enregistrement obsolète.
    version: string
    actionsCount: number
    interviews: LeadWithPerson["person"]["interviews"]
    hasContactRole: boolean
    opportunities: readonly OpportunitySummary[]
    signals: readonly SignalItem[]
  }

// La personne aplatie sur son rôle Lead : liste et formulaire lisent une seule forme, jamais une relation imbriquée.
function toAdminLead(row: LeadWithPerson, now: Date): AdminLead {
  const { prospectingActions, interviews } = row.person
  return {
    id: row.personId,
    ...flattenPerson(row.person),
    optedOutAt: row.person.optedOutAt,
    exchangesErasedAt: row.person.exchangesErasedAt,
    lastContactAt: lastContactAtOf(prospectingActions, interviews, now),
    plannedCalls: prospectingActions.filter((action) =>
      isPlannedCall(action.channel, action.status),
    ),
    origin: row.origin,
    status: row.status,
    interest: row.interest,
    channel: row.channel,
    score: row.score,
    ...pointsOf(row),
    createdAt: row.createdAt,
    version: leadVersion(row),
    actionsCount: row.person._count.prospectingActions,
    interviews,
    hasContactRole: row.person.contact !== null,
    opportunities: row.person.referredOpportunities,
    signals: row.person.signals.map(withVersion),
  }
}

// Sans `use cache`, comme les autres lectures admin : elle relit la base juste après ses propres mutations.
export async function findAllLeadsForAdmin(now = new Date()): Promise<AdminLead[]> {
  const rows = await prisma.lead.findMany({
    include: adminLeadIncludeAt(now),
    orderBy: { person: personNameOrder },
  })
  return rows.map((row) => toAdminLead(row, now))
}

export async function findLeadByIdForAdmin(
  personId: PersonId,
  now = new Date(),
): Promise<AdminLead | null> {
  const row = await prisma.lead.findUnique({
    where: { personId },
    include: adminLeadIncludeAt(now),
  })
  return row ? toAdminLead(row, now) : null
}

function deletionLabelOf(lead: Pick<AdminLead, "id" | "name" | "optedOutAt">): string {
  if (lead.optedOutAt !== null) return OPTED_OUT_HIT_LABEL
  // Le nom n'est nul que sur une personne opposée : le reste serait une fiche corrompue, à ne pas masquer par un nom vide.
  if (lead.name === null) throw new Error(`Person ${lead.id} has neither a name nor an opt-out`)
  return lead.name
}

export interface LeadDeletionFacts {
  readonly label: string
  readonly optedOut: boolean
  readonly status: LeadStatus
  readonly retentionEnd: Date
  readonly retentionOver: boolean
  readonly actionCount: number
  readonly interviewCount: number
  readonly referredCount: number
}

// Même ligne `AdminLead` que la facette « Échéance : Dépassée » : les refus d'un agent et le filtre de l'admin ne peuvent pas diverger.
export async function findLeadDeletionFacts(
  personId: PersonId,
  now: Date,
): Promise<LeadDeletionFacts | null> {
  const lead = await findLeadByIdForAdmin(personId, now)
  if (lead === null) return null

  return {
    label: deletionLabelOf(lead),
    optedOut: lead.optedOutAt !== null,
    status: lead.status,
    retentionEnd: retentionEndOf(lead),
    retentionOver: isRetentionOver(lead, now),
    actionCount: lead.actionsCount,
    interviewCount: lead.interviews.length,
    referredCount: lead.opportunities.length,
  }
}

// La conservation n'a pas d'équivalent SQL : les identifiants se calculent en mémoire sur les mêmes lignes que l'admin.
export async function findRetentionOverLeadIds(now: Date): Promise<PersonId[]> {
  const leads = await findAllLeadsForAdmin(now)
  return leads
    .filter((lead) => isRetentionOver(lead, now))
    .map((lead) => personIdSchema.parse(lead.id))
}

// Lecture légère de la personne d'un lead, pour décider de la lecture complète.
export async function findLeadPerson(personId: PersonId) {
  const row = await prisma.lead.findUnique({
    where: { personId },
    select: { person: { select: { id: true, name: true, optedOutAt: true } } },
  })
  return row?.person ?? null
}

// Leads d'une entreprise : une fiche en opposition a perdu son entreprise, elle n'y apparaît plus. Relation lue imbriquée exprès, cette liste ne sert qu'à construire des liens ; `AdminLead` reste la seule forme aplatie.
export async function findLeadsOfCompany(companyId: CompanyId) {
  return prisma.lead.findMany({
    where: { person: { companyId } },
    select: {
      personId: true,
      createdAt: true,
      person: {
        select: { name: true, email: true, linkedinUrl: true, jobRole: true, metAt: true },
      },
    },
    orderBy: { person: personNameOrder },
  })
}

const leadRowSelect = {
  personId: true,
  status: true,
  score: true,
  updatedAt: true,
  person: { select: personRowSelect },
} as const

// Une personne opposée n'est jamais listée : la garde est ici, pas chez l'appelant.
export async function findLeadsPage(
  page: PageQuery<Prisma.LeadWhereInput, Prisma.LeadOrderByWithRelationInput>,
) {
  const where: Prisma.LeadWhereInput = { AND: [page.where, { person: { optedOutAt: null } }] }
  const [rows, total] = await prisma.$transaction([
    prisma.lead.findMany({ ...page, where, select: leadRowSelect }),
    prisma.lead.count({ where }),
  ])
  return {
    rows: rows.map((row) => ({
      ...toPersonRow(row),
      status: row.status,
      score: row.score,
      updatedAt: row.updatedAt,
    })),
    total,
  }
}
