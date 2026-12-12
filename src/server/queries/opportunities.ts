import "server-only"

import type { OpportunityStatus, Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { withVersion } from "@/lib/record-version"
import { companyRefSelect } from "@/server/queries/company-ref"
import { orderedInterviewSelect } from "@/server/queries/interviews"
import { type PageQuery, personRefSelect } from "@/server/queries/persons"

const adminOpportunityInclude = {
  referrer: { select: { ...personRefSelect, company: { select: { logoFilename: true } } } },
  intermediary: { select: companyRefSelect },
  client: { select: companyRefSelect },
  interviews: {
    select: { ...orderedInterviewSelect, status: true },
    orderBy: { scheduledAt: "asc" },
  },
} as const

// `version` : le formulaire la relit à l'ouverture pour refuser un enregistrement obsolète.
export type AdminOpportunity = Prisma.OpportunityGetPayload<{
  include: typeof adminOpportunityInclude
}> & { version: string }

export const opportunitySummarySelect = {
  id: true,
  title: true,
  status: true,
  dailyRate: true,
  startMonth: true,
  createdAt: true,
  client: { select: { id: true, name: true } },
} as const

export type OpportunitySummary = Prisma.OpportunityGetPayload<{
  select: typeof opportunitySummarySelect
}>

// Sans 'use cache', comme les autres lectures admin : l'admin relit la base juste après ses mutations.
export async function findAllOpportunitiesForAdmin(): Promise<AdminOpportunity[]> {
  const rows = await prisma.opportunity.findMany({
    include: adminOpportunityInclude,
    orderBy: { updatedAt: "desc" },
  })
  return rows.map(withVersion)
}

export async function findOpportunityByIdForAdmin(id: string): Promise<AdminOpportunity | null> {
  const row = await prisma.opportunity.findUnique({
    where: { id },
    include: adminOpportunityInclude,
  })
  return row && withVersion(row)
}

export async function findOpportunityOptions() {
  return prisma.opportunity.findMany({
    where: { status: { notIn: ["REFUSEE", "DECLINEE", "ABANDONNEE"] } },
    select: {
      id: true,
      title: true,
      intermediary: { select: { name: true } },
      client: { select: { name: true } },
    },
    orderBy: { title: "asc" },
  })
}

export type OpportunityOption = Awaited<ReturnType<typeof findOpportunityOptions>>[number]

export interface OpportunityDeletionFacts {
  readonly title: string
  readonly status: OpportunityStatus
  readonly interviews: readonly { readonly id: string }[]
}

// Libellé, statut et entretiens : ce que le refus d'un agent lit à l'appel, la fiche pouvant changer depuis sa recherche.
export function findOpportunityDeletionFacts(id: string): Promise<OpportunityDeletionFacts | null> {
  return prisma.opportunity.findUnique({
    where: { id },
    select: {
      title: true,
      status: true,
      interviews: { select: { id: true }, orderBy: { id: "asc" } },
    },
  })
}

// Titre et noms des deux entreprises suffisent à la recherche des outils.
export async function findOpportunitySearchRows() {
  return prisma.opportunity.findMany({
    select: {
      id: true,
      title: true,
      status: true,
      intermediary: { select: { name: true } },
      client: { select: { name: true } },
    },
    orderBy: { title: "asc" },
  })
}

const opportunityRowSelect = {
  id: true,
  title: true,
  status: true,
  dailyRate: true,
  startMonth: true,
  updatedAt: true,
  client: { select: { id: true, name: true } },
  intermediary: { select: { id: true, name: true } },
} as const

export async function findOpportunitiesPage(
  page: PageQuery<Prisma.OpportunityWhereInput, Prisma.OpportunityOrderByWithRelationInput>,
) {
  const [rows, total] = await prisma.$transaction([
    prisma.opportunity.findMany({ ...page, select: opportunityRowSelect }),
    prisma.opportunity.count({ where: page.where }),
  ])
  return { rows, total }
}
