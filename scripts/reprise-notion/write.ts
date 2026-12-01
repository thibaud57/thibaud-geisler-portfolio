import type { Company, Prisma } from "@/generated/prisma/client"
import { companyCrmFields, companyFields } from "@/lib/crm/companies"
import { companyIdSchema } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { CompanyInput } from "@/lib/schemas/company"
import { refreshCompanyLogo } from "@/server/crm/companies"

import { LISTS, type Issue, type Prepared } from "./import-file"

type ExistingCompany = Pick<Company, "id" | "slug">

export interface Replacement {
  companies: {
    // Clé Notion vers identifiant de l'app
    update: ReadonlyMap<string, string>
    // Clés Notion
    create: readonly string[]
    remove: readonly ExistingCompany[]
    keep: readonly ExistingCompany[]
  }
  excludedPersons: readonly {
    key: string
    reason: "opted_out_email" | "opted_out_linkedin" | "journal"
  }[]
}

type ExcludedPerson = Replacement["excludedPersons"][number]

export async function countCrmRows(db: Prisma.TransactionClient = prisma) {
  return {
    companies: await db.company.count(),
    persons: await db.person.count(),
    leads: await db.lead.count(),
    contacts: await db.contact.count(),
    prospectingActions: await db.prospectingAction.count(),
    opportunities: await db.opportunity.count(),
    interviews: await db.interview.count(),
    signals: await db.signal.count(),
    weeklyReviews: await db.weeklyReview.count(),
  }
}

export type CrmCounts = Awaited<ReturnType<typeof countCrmRows>>

const OPPOSED = { optedOutAt: { not: null } } as const

// Ce qu'une personne opposée garde à travers la reprise : sa fiche réduite, son rôle Lead et ses actions faites
async function countOpposedRows() {
  return {
    persons: await prisma.person.count({ where: OPPOSED }),
    leads: await prisma.lead.count({ where: { person: OPPOSED } }),
    prospectingActions: await prisma.prospectingAction.count({ where: { person: OPPOSED } }),
  }
}

// Ce que l'écriture reprend du fichier : une personne écartée part avec ses rôles, ses actions et ses signaux ; une fiche qui la cite est reprise sans ce lien
function withoutExcluded(p: Prepared, plan: Replacement): Prepared {
  const excluded = new Set(plan.excludedPersons.map((person) => person.key))
  const isWritten = (personKey: string | null) => personKey === null || !excluded.has(personKey)
  return {
    ...p,
    persons: p.persons.filter(({ record }) => isWritten(record.key)),
    leads: p.leads.filter(({ record }) => isWritten(record.personKey)),
    contacts: p.contacts.filter(({ record }) => isWritten(record.personKey)),
    prospectingActions: p.prospectingActions.filter(({ record }) => isWritten(record.personKey)),
    opportunities: p.opportunities.map((row) =>
      isWritten(row.record.referrerKey)
        ? row
        : { ...row, record: { ...row.record, referrerKey: null } },
    ),
    interviews: p.interviews.map((row) => ({
      ...row,
      data: { ...row.data, correspondentIds: row.data.correspondentIds.filter(isWritten) },
    })),
    signals: p.signals.filter(({ record }) => isWritten(record.personKey)),
  }
}

// Comptes attendus après écriture, à lire avant elle : ce que le fichier apporte, plus ce que gardent les personnes opposées
export async function expectedCounts(p: Prepared, plan: Replacement): Promise<CrmCounts> {
  const written = withoutExcluded(p, plan)
  const opposed = await countOpposedRows()
  const { update, create, keep } = plan.companies
  return {
    companies: update.size + create.length + keep.length,
    persons: written.persons.length + opposed.persons,
    leads: written.leads.length + opposed.leads,
    contacts: written.contacts.length,
    prospectingActions: written.prospectingActions.length + opposed.prospectingActions,
    opportunities: written.opportunities.length,
    interviews: written.interviews.length,
    signals: written.signals.length,
    weeklyReviews: written.weeklyReviews.length,
  }
}

function nameKey(name: string): string {
  return name.trim().toLocaleLowerCase("fr")
}

// Même site sous http ou https, avec ou sans www ni barre finale
function siteKey(websiteUrl: string | null): string | null {
  if (websiteUrl === null) return null
  const { hostname, pathname } = new URL(websiteUrl)
  return `${hostname.replace(/^www\./, "")}${pathname.replace(/\/+$/, "")}`.toLowerCase()
}

export async function planReplacement(
  p: Prepared,
): Promise<{ plan: Replacement; issues: Issue[] }> {
  const issues: Issue[] = []
  const existing = await prisma.company.findMany({
    select: {
      id: true,
      slug: true,
      name: true,
      websiteUrl: true,
      types: true,
      _count: { select: { clientMetas: true } },
    },
    orderBy: { slug: "asc" },
  })

  const matches = p.companies.map(({ record, data }) => {
    const site = siteKey(data.websiteUrl)
    const found =
      record.existingSlug === null
        ? existing.filter(
            (company) =>
              company.slug === data.slug ||
              nameKey(company.name) === nameKey(data.name) ||
              (site !== null && siteKey(company.websiteUrl) === site),
          )
        : existing.filter((company) => company.slug === record.existingSlug)
    return { key: record.key, existingSlug: record.existingSlug, found }
  })

  const update = new Map<string, string>()
  const claimedBy = new Map<string, string>()
  for (const { key, existingSlug, found } of matches) {
    const [match, ...others] = found
    if (match === undefined) {
      if (existingSlug !== null) {
        issues.push({
          list: "companies",
          key,
          message: `fiche de l'app introuvable : ${existingSlug}`,
        })
      }
      continue
    }
    if (others.length > 0) {
      issues.push({
        list: "companies",
        key,
        message: `rapprochement ambigu (${found.map((company) => company.slug).join(", ")}) : renseigner existingSlug`,
      })
      continue
    }
    const claimant = claimedBy.get(match.id)
    if (claimant !== undefined) {
      issues.push({
        list: "companies",
        key,
        message: `même fiche de l'app (${match.slug}) que ${claimant} : à fusionner au fichier`,
      })
      continue
    }
    claimedBy.set(match.id, key)
    update.set(key, match.id)
  }

  // Une fiche de l'app visée par un rapprochement non tranché n'est ni supprimée ni gardée : la simulation s'arrête sur ce point
  const candidates = new Set(matches.flatMap(({ found }) => found.map((company) => company.id)))
  const absent = existing.filter((company) => !candidates.has(company.id))
  // Un projet du site ou la société du propriétaire porte la fiche : Notion ne la connaît pas forcément
  const isKept = (company: (typeof existing)[number]) =>
    company._count.clientMetas > 0 || company.types.includes("MA_SOCIETE")

  const opposed = await prisma.person.findMany({
    where: OPPOSED,
    select: { email: true, linkedinUrl: true },
  })
  const opposedEmails = new Set(opposed.map((person) => person.email))
  const opposedLinkedins = new Set(opposed.map((person) => person.linkedinUrl))
  const recognized = p.persons.flatMap(({ record, data }): ExcludedPerson[] =>
    data.email !== null && opposedEmails.has(data.email)
      ? [{ key: record.key, reason: "opted_out_email" }]
      : data.linkedinUrl !== null && opposedLinkedins.has(data.linkedinUrl)
        ? [{ key: record.key, reason: "opted_out_linkedin" }]
        : [],
  )

  return {
    plan: {
      companies: {
        update,
        create: matches.filter(({ found }) => found.length === 0).map(({ key }) => key),
        remove: absent.filter((company) => !isKept(company)),
        keep: absent.filter(isKept),
      },
      excludedPersons: [
        ...recognized,
        ...p.excludedPersonKeys.map((key): ExcludedPerson => ({ key, reason: "journal" })),
      ],
    },
    issues,
  }
}

function idOf(ids: ReadonlyMap<string, string>, key: string): string {
  const id = ids.get(key)
  if (id === undefined) throw new Error(`Clé sans fiche écrite : ${key}`)
  return id
}

function optionalIdOf(ids: ReadonlyMap<string, string>, key: string | null): string | null {
  return key === null ? null : idOf(ids, key)
}

type PublicFields = Pick<Company, "sectors" | "size" | "websiteUrl" | "logoFilename">

// Les champs publics alimentent le site publié : Notion n'en remplit que les vides. Slug, nom et entité légale ne sont pas touchés
function mergeIntoExisting(existing: PublicFields, data: CompanyInput) {
  return {
    sectors: existing.sectors.length > 0 ? existing.sectors : data.sectors,
    size: existing.size ?? data.size,
    websiteUrl: existing.websiteUrl ?? data.websiteUrl,
    logoFilename: existing.logoFilename ?? data.logoFilename,
    ...companyCrmFields(data),
  }
}

class RolledBack extends Error {
  constructor(readonly counts: CrmCounts) {
    super("Écriture annulée")
  }
}

// `rollback` joue toute l'écriture puis l'annule : la simulation éprouve ainsi les contraintes de la base (unicités, clés étrangères, CHECK), que les schémas ne voient pas. `commit` n'écrit que si les comptes lus dans la transaction sont ceux attendus.
export async function writeAll(
  p: Prepared,
  plan: Replacement,
  expected: CrmCounts,
  mode: "commit" | "rollback",
): Promise<{ counts: CrmCounts; committed: boolean }> {
  const file = withoutExcluded(p, plan)
  const removedIds = plan.companies.remove.map((company) => company.id)

  const written = prisma.$transaction(
    async (tx) => {
      // Les runs portaient sur les fiches remplacées
      await tx.crmJobRun.deleteMany()
      await tx.interview.deleteMany()
      // Avant les entreprises : une opportunité retient son ESN et son client (Restrict)
      await tx.opportunity.deleteMany()
      await tx.weeklyReview.deleteMany()
      // Cascade : rôles, actions et signaux partent avec la personne. Une personne opposée reste telle quelle, avec son rôle Lead et ses actions
      await tx.person.deleteMany({ where: { optedOutAt: null } })
      // Restent ceux des entreprises : l'opposition a déjà supprimé ceux de la personne
      await tx.signal.deleteMany()

      const removed = await tx.company.findMany({
        where: { id: { in: removedIds } },
        select: { legalEntity: { select: { id: true, addressId: true } } },
      })
      await tx.company.deleteMany({ where: { id: { in: removedIds } } })
      // L'entité légale d'une entreprise supprimée devient orpheline, sauf si l'éditeur du site ou un sous-traitant du registre la porte aussi
      const entities = removed.flatMap(({ legalEntity }) => (legalEntity ? [legalEntity] : []))
      await tx.legalEntity.deleteMany({
        where: {
          id: { in: entities.map((entity) => entity.id) },
          publisher: { is: null },
          processings: { none: {} },
        },
      })
      // L'adresse ne part pas avec son entité (SetNull dans l'autre sens) : seule celle d'une entité encore là reste
      await tx.address.deleteMany({
        where: {
          id: { in: entities.flatMap(({ addressId }) => (addressId ? [addressId] : [])) },
          legalEntity: { is: null },
        },
      })

      const companyIds = new Map<string, string>()
      for (const { record, data } of file.companies) {
        const existingId = plan.companies.update.get(record.key)
        if (existingId === undefined) {
          const { id } = await tx.company.create({
            data: { ...companyFields(data), createdAt: record.createdAt },
            select: { id: true },
          })
          companyIds.set(record.key, id)
          continue
        }
        const existing = await tx.company.findUniqueOrThrow({
          where: { id: existingId },
          select: { sectors: true, size: true, websiteUrl: true, logoFilename: true },
        })
        await tx.company.update({
          where: { id: existingId },
          data: mergeIntoExisting(existing, data),
        })
        companyIds.set(record.key, existingId)
      }

      // Un rôle référence l'id de la personne (Lead.personId/Contact.personId sont aussi leur clé primaire) : une seule map suffit pour rôles, opportunités, entretiens et signaux.
      const personIds = new Map<string, string>()
      for (const { record, data } of file.persons) {
        const { id } = await tx.person.create({
          data: {
            ...data,
            companyId: optionalIdOf(companyIds, record.companyKey),
            createdAt: record.createdAt,
          },
          select: { id: true },
        })
        personIds.set(record.key, id)
      }

      for (const { record, data } of file.leads) {
        await tx.lead.create({
          data: {
            ...data,
            score: record.score,
            personId: idOf(personIds, record.personKey),
            createdAt: record.createdAt,
          },
        })
      }

      for (const { record, data } of file.contacts) {
        await tx.contact.create({
          data: {
            ...data,
            personId: idOf(personIds, record.personKey),
            createdAt: record.createdAt,
          },
        })
      }

      // La cohérence statut / date de réponse est déjà imposée par la simulation : rien à recalculer, sinon une date serait inventée
      for (const { record, data } of file.prospectingActions) {
        await tx.prospectingAction.create({
          data: {
            ...data,
            personId: idOf(personIds, record.personKey),
            createdAt: record.createdAt,
          },
        })
      }

      const opportunityIds = new Map<string, string>()
      for (const { record, data } of file.opportunities) {
        const { id } = await tx.opportunity.create({
          data: {
            ...data,
            referrerId: optionalIdOf(personIds, record.referrerKey),
            intermediaryId: optionalIdOf(companyIds, record.intermediaryKey),
            clientId: optionalIdOf(companyIds, record.clientKey),
            createdAt: record.createdAt,
          },
          select: { id: true },
        })
        opportunityIds.set(record.key, id)
      }

      for (const { record, data } of file.interviews) {
        const { correspondentIds, newCorrespondents, opportunityId, ...fields } = data
        await tx.interview.create({
          data: {
            ...fields,
            opportunityId: idOf(opportunityIds, record.opportunityKey),
            correspondents: {
              connect: correspondentIds.map((personKey) => ({ id: idOf(personIds, personKey) })),
            },
            createdAt: record.createdAt,
          },
        })
      }

      for (const { record, data } of file.signals) {
        await tx.signal.create({
          data: {
            ...data,
            companyId: optionalIdOf(companyIds, record.companyKey),
            personId: optionalIdOf(personIds, record.personKey),
            createdAt: record.createdAt,
          },
        })
      }

      for (const { record, data } of file.weeklyReviews) {
        await tx.weeklyReview.create({ data: { ...data, createdAt: record.createdAt } })
      }

      const counts = await countCrmRows(tx)
      const asExpected = LISTS.every((list) => counts[list] === expected[list])
      if (mode === "rollback" || !asExpected) throw new RolledBack(counts)
      return { counts, committed: true }
    },
    // Des centaines d'écritures en série : le délai par défaut de 5 s ne suffit pas
    { timeout: 300_000 },
  )
  return written.catch((err: unknown) => {
    if (err instanceof RolledBack) return { counts: err.counts, committed: false }
    throw err
  })
}

export interface LogoFailure {
  slug: string
  reason: string
}

// Hors transaction : un site lent ou sans icône ne doit pas annuler la reprise. Une fiche déjà dans l'app garde son logo
export async function fetchMissingLogos(p: Prepared, plan: Replacement): Promise<LogoFailure[]> {
  const created = new Set(plan.companies.create)
  const slugs = p.companies
    .filter(({ record }) => created.has(record.key))
    .map(({ data }) => data.slug)
  const companies = await prisma.company.findMany({
    where: { slug: { in: slugs }, logoFilename: null, websiteUrl: { not: null } },
    select: { id: true, slug: true },
  })
  const failures: LogoFailure[] = []
  for (const company of companies) {
    const result = await refreshCompanyLogo(companyIdSchema.parse(company.id))
    if (!result.ok) failures.push({ slug: company.slug, reason: result.error.code })
  }
  return failures
}
