export interface StaleError {
  code: "stale"
}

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

// Les parties que le formulaire lead écrit : la personne et son rôle de lead.
export function leadVersion(lead: { personUpdatedAt: Date; leadUpdatedAt: Date }): string {
  return recordVersion([lead.personUpdatedAt, lead.leadUpdatedAt])
}
