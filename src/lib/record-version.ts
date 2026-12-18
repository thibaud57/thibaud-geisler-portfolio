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

// Valeur fixe d'un formulaire ouvert sur un engagement sans journal : tant qu'il n'existe pas, rien n'a changé.
export const NO_JOURNAL_VERSION = new Date(0).toISOString()

export function journalVersion(journal: { updatedAt: Date } | null): string {
  return journal === null ? NO_JOURNAL_VERSION : recordVersion([journal.updatedAt])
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
