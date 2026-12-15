import "server-only"

import type { ContactStatus, ContactType, Prisma } from "@/generated/prisma/client"
import { toMonthValue } from "@/lib/crm/opportunities"
import type { PersonId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { contactVersion } from "@/lib/record-version"
import { companyRefSelect } from "@/server/queries/company-ref"
import {
  flattenPerson,
  type FlatPerson,
  type PageQuery,
  personNameOrder,
  personRowSelect,
  toPersonRow,
} from "@/server/queries/persons"

const contactRecordInclude = {
  person: {
    include: { company: { select: companyRefSelect }, lead: { select: { personId: true } } },
  },
} as const

type ContactRow = Prisma.ContactGetPayload<{ include: typeof contactRecordInclude }>

// La personne aplatie sur son rôle Contact : liste et formulaire lisent une seule forme.
export type ContactRecord = FlatPerson & {
  id: string
  types: readonly ContactType[]
  status: ContactStatus
  // `contactVersion` : le formulaire la relit à l'ouverture pour refuser un enregistrement obsolète.
  version: string
  hasLeadRole: boolean
}

export type AdminContact = ContactRecord

function toContactRecord(row: ContactRow): ContactRecord {
  return {
    id: row.personId,
    ...flattenPerson(row.person),
    types: row.types,
    status: row.status,
    version: contactVersion(row),
    hasLeadRole: row.person.lead !== null,
  }
}

// Sans `use cache`, comme les autres lectures admin : elle relit la base juste après ses propres mutations.
export async function findAllContactsForAdmin(): Promise<AdminContact[]> {
  const rows = await prisma.contact.findMany({
    include: contactRecordInclude,
    orderBy: { person: personNameOrder },
  })
  return rows.map(toContactRecord)
}

export async function findContactByIdForAdmin(personId: PersonId): Promise<ContactRecord | null> {
  const row = await prisma.contact.findUnique({
    where: { personId },
    include: contactRecordInclude,
  })
  return row ? toContactRecord(row) : null
}

export interface ContactDeletionFacts {
  readonly label: string
  readonly interviewCount: number
  readonly referredCount: number
  // Les CRA dont le contact est destinataire : un CRA envoyé garde sa liste, le contact ne s'en retire pas.
  readonly reports: readonly {
    readonly id: string
    readonly month: string
    readonly sent: boolean
  }[]
}

// Un contact n'est jamais une personne opposée (l'opposition retire le rôle) : son nom existe toujours.
export async function findContactDeletionFacts(
  personId: PersonId,
): Promise<ContactDeletionFacts | null> {
  const contact = await prisma.contact.findUnique({
    where: { personId },
    select: {
      person: {
        select: {
          name: true,
          _count: { select: { interviews: true, referredOpportunities: true } },
          activityReports: {
            select: { id: true, month: true, sentAt: true },
            orderBy: { month: "asc" },
          },
        },
      },
    },
  })
  if (contact === null) return null

  const { name, _count } = contact.person
  if (name === null) throw new Error(`Contact ${personId} has no name`)
  return {
    label: name,
    interviewCount: _count.interviews,
    referredCount: _count.referredOpportunities,
    reports: contact.person.activityReports.map(({ id, month, sentAt }) => ({
      id,
      month: toMonthValue(month),
      sent: sentAt !== null,
    })),
  }
}

const contactRowSelect = {
  personId: true,
  types: true,
  status: true,
  updatedAt: true,
  person: { select: personRowSelect },
} as const

export async function findContactsPage(
  page: PageQuery<Prisma.ContactWhereInput, Prisma.ContactOrderByWithRelationInput>,
) {
  const [rows, total] = await prisma.$transaction([
    prisma.contact.findMany({ ...page, select: contactRowSelect }),
    prisma.contact.count({ where: page.where }),
  ])
  return {
    rows: rows.map((row) => ({
      ...toPersonRow(row),
      status: row.status,
      types: row.types,
      updatedAt: row.updatedAt,
    })),
    total,
  }
}
