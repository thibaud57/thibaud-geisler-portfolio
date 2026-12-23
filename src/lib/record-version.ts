import type { EngagementJournal } from "@/generated/prisma/client"
import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"

export interface StaleError {
  code: "stale"
}

export const RECORD_VERSION_FIELD = "version"

export const isStale = (error: { code: string }): error is StaleError => error.code === "stale"

// Message d'état de formulaire commun : `useSaveFeedback` le traduit sans configuration par formulaire.
export type RecordStaleMessage = "record_stale"

// Un instant ISO se compare par chaîne : même fuseau (UTC) et même précision à la milliseconde.
export function recordVersion(timestamps: readonly (Date | null | undefined)[]): string {
  const instants = timestamps.flatMap((timestamp) => (timestamp ? [timestamp.getTime()] : []))
  return new Date(Math.max(...instants)).toISOString()
}

// Les parties que le formulaire entreprise écrit : l'entreprise, son entité légale et son siège.
export function companyVersion(company: {
  updatedAt: Date
  legalEntity: { updatedAt: Date; address: { updatedAt: Date } | null } | null
}): string {
  return recordVersion([
    company.updatedAt,
    company.legalEntity?.updatedAt,
    company.legalEntity?.address?.updatedAt,
  ])
}

type JournalContent = Pick<EngagementJournal, "updatedAt" | "exitRole" | "endMonth" | "details">

const isBlankJournal = ({ exitRole, endMonth, details }: JournalContent): boolean =>
  exitRole === null &&
  endMonth === null &&
  (details === null || details === ENGAGEMENT_DETAILS_TEMPLATE)

// Valeur fixe d'un formulaire ouvert sur un engagement sans journal : tant que rien n'y est écrit, rien n'a changé.
export const NO_JOURNAL_VERSION = new Date(0).toISOString()

// Un journal vierge vaut un journal absent : la première note le crée au gabarit, à côté de la page ouverte, sans changer ce que ses champs montrent. Une version qui bougerait remonterait l'éditeur et refuserait l'enregistrement.
export function journalVersion(journal: JournalContent | null): string {
  return journal === null || isBlankJournal(journal)
    ? NO_JOURNAL_VERSION
    : recordVersion([journal.updatedAt])
}

interface PersonRoleRow {
  updatedAt: Date
  person: { updatedAt: Date }
}

// Les parties que le formulaire lead ou contact écrit : la personne et son rôle.
export function personRoleVersion(row: PersonRoleRow): string {
  return recordVersion([row.updatedAt, row.person.updatedAt])
}

export const leadVersion = personRoleVersion

export const contactVersion = personRoleVersion

// Les parties que le formulaire projet écrit : le projet et ses métadonnées client.
export function projectVersion(project: {
  updatedAt: Date
  clientMeta: { updatedAt: Date } | null
}): string {
  return recordVersion([project.updatedAt, project.clientMeta?.updatedAt])
}

export const withVersion = <T extends { updatedAt: Date }>(row: T): T & { version: string } => ({
  ...row,
  version: recordVersion([row.updatedAt]),
})
