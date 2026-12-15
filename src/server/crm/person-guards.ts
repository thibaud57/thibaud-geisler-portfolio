import "server-only"
import { revalidatePath } from "next/cache"

import type { Prisma } from "@/generated/prisma/client"
import {
  ADMIN_COMPANIES_PATH,
  ADMIN_CONTACTS_PATH,
  ADMIN_INTERVIEWS_PATH,
  ADMIN_LEADS_PATH,
  ADMIN_OPPORTUNITIES_PATH,
  ADMIN_PROSPECTING_ACTIONS_PATH,
} from "@/lib/admin/routes"
import { isOptOutOver, optOutEndOf } from "@/lib/crm/person-retention"
import type { PersonId } from "@/lib/ids"
import { personRoleVersion } from "@/lib/record-version"

export type IdentityField = "email" | "linkedinUrl"

export type ConflictField = IdentityField | "personId"

export type PersonRole = "lead" | "contact"

export type PersonConflict =
  | {
      reason: "exists"
      field: ConflictField
      personName: string | null
      roles: Record<PersonRole, boolean>
    }
  | { reason: "opted_out"; field: ConflictField; optedOutAt: Date }
  | { reason: "person_missing" | "not_a_lead" | "no_lead_role"; field: "personId" }

// Porte les données du conflit, sans texte : chaque adaptateur (formulaire admin, outil MCP) rend le sien.
export class PersonConflictError extends Error {
  readonly conflict: PersonConflict

  constructor(conflict: PersonConflict) {
    super(`Person conflict: ${conflict.reason}`)
    this.conflict = conflict
  }
}

// Une personne opposée ne se modifie pas et ne se supprime qu'au terme de sa rétention.
export class PersonLockedError extends Error {}

// Le verrou de suppression porte la fin des 3 ans : l'adaptateur la rend à l'admin et à l'agent.
export class PersonRetentionLockedError extends PersonLockedError {
  readonly until: Date

  constructor(until: Date) {
    super("Person locked until the end of the opt-out retention")
    this.until = until
  }
}

interface IdentityConflict {
  field: IdentityField
  name: string | null
  optedOutAt: Date | null
  roles: Record<PersonRole, boolean>
}

// Leads et contacts affichent le résumé du rôle de l'autre, les opportunités leur apporteur, les entretiens leurs correspondants, les entreprises leurs personnes et leur premier contact, les actions de prospection le nom, l'e-mail et l'entreprise de leur lead : toute écriture sur une personne rafraîchit ces listes.
export function revalidatePersonLists(): void {
  revalidatePath(ADMIN_PROSPECTING_ACTIONS_PATH, "layout")
  revalidatePath(ADMIN_LEADS_PATH, "layout")
  revalidatePath(ADMIN_CONTACTS_PATH, "layout")
  revalidatePath(ADMIN_OPPORTUNITIES_PATH, "layout")
  revalidatePath(ADMIN_INTERVIEWS_PATH, "layout")
  revalidatePath(ADMIN_COMPANIES_PATH, "layout")
}

// L'unicité en base arrête déjà le doublon : lire avant d'écrire sert seulement à nommer la personne et à détecter une opposition à la prospection.
async function findIdentityConflict(
  client: Prisma.TransactionClient,
  data: { email?: string | null; linkedinUrl?: string | null },
  currentPersonId: PersonId | null,
): Promise<IdentityConflict | null> {
  const identities: Prisma.PersonWhereInput[] = [
    ...(data.email ? [{ email: data.email }] : []),
    ...(data.linkedinUrl ? [{ linkedinUrl: data.linkedinUrl }] : []),
  ]
  if (identities.length === 0) return null

  const existing = await client.person.findFirst({
    where: { OR: identities, ...(currentPersonId ? { NOT: { id: currentPersonId } } : {}) },
    select: {
      name: true,
      email: true,
      optedOutAt: true,
      lead: { select: { personId: true } },
      contact: { select: { personId: true } },
    },
    // L'opposition prime : elle doit être signalée même si une autre personne partage l'autre identifiant.
    orderBy: { optedOutAt: { sort: "desc", nulls: "last" } },
  })
  if (!existing) return null

  const field: IdentityField = data.email && existing.email === data.email ? "email" : "linkedinUrl"
  return {
    field,
    name: existing.name,
    optedOutAt: existing.optedOutAt,
    roles: { lead: existing.lead !== null, contact: existing.contact !== null },
  }
}

export async function assertNewIdentity(
  client: Prisma.TransactionClient,
  data: { email?: string | null; linkedinUrl?: string | null },
  currentPersonId: PersonId | null,
): Promise<void> {
  const conflict = await findIdentityConflict(client, data, currentPersonId)
  if (!conflict) return

  if (conflict.optedOutAt) {
    throw new PersonConflictError({
      reason: "opted_out",
      field: conflict.field,
      optedOutAt: conflict.optedOutAt,
    })
  }
  throw new PersonConflictError({
    reason: "exists",
    field: conflict.field,
    personName: conflict.name,
    roles: conflict.roles,
  })
}

// Le verrou de ligne attend le commit d'une opposition en cours (son UPDATE prend le même) : sans lui, la fiche vidée serait repeuplée par l'écriture qui suit la lecture, et une attache poserait son rôle après le `deleteMany` de l'opposition.
export function lockPerson(
  tx: Prisma.TransactionClient,
  personId: PersonId,
): Promise<{ optedOutAt: Date | null }[]> {
  return tx.$queryRaw`SELECT "optedOutAt" FROM "freelance"."Person" WHERE id = ${personId} FOR UPDATE`
}

// La version relue sous le verrou de la personne ne change plus avant l'écriture qui suit.
export async function readRoleVersion(
  tx: Prisma.TransactionClient,
  personId: PersonId,
  role: PersonRole,
): Promise<string | null> {
  await lockPerson(tx, personId)
  const select = { updatedAt: true, person: { select: { updatedAt: true } } } as const
  const current =
    role === "lead"
      ? await tx.lead.findUnique({ where: { personId }, select })
      : await tx.contact.findUnique({ where: { personId }, select })
  return current && personRoleVersion(current)
}

export async function findOptedOutAt(
  tx: Prisma.TransactionClient,
  personId: PersonId,
): Promise<Date | null> {
  const [person] = await lockPerson(tx, personId)
  return person?.optedOutAt ?? null
}

// Une personne opposée ne se modifie pas : sa fiche vidée est la seule trace qui empêche de la reprospecter.
export async function assertNotOptedOut(
  tx: Prisma.TransactionClient,
  personId: PersonId,
): Promise<void> {
  if (await findOptedOutAt(tx, personId)) throw new PersonLockedError()
}

// La même trace ne se supprime qu'au terme de ses 3 ans : la perdre plus tôt rouvrirait la personne à la prospection.
export async function assertOptOutOver(
  tx: Prisma.TransactionClient,
  personId: PersonId,
): Promise<void> {
  const optedOutAt = await findOptedOutAt(tx, personId)
  if (optedOutAt && !isOptOutOver(optedOutAt, new Date())) {
    throw new PersonRetentionLockedError(optOutEndOf(optedOutAt))
  }
}

// Une seule instruction conditionnelle : lire l'autre rôle puis supprimer laisserait une fenêtre où un rôle posé entre-temps ferait disparaître la personne avec lui.
// La personne destinataire d'un CRA envoyé reste, sans rôle : sa suppression retirerait sa ligne de la liste qui atteste à qui le CRA est parti (conservé 10 ans).
export function deletePersonIfRoleless(
  tx: Prisma.TransactionClient,
  personId: PersonId,
): Promise<Prisma.BatchPayload> {
  return tx.person.deleteMany({
    where: {
      id: personId,
      lead: { is: null },
      contact: { is: null },
      activityReports: { none: { sentAt: { not: null } } },
    },
  })
}
