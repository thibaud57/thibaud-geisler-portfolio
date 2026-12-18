import type { EngagementRow } from "@/server/queries/engagements"

// Ce que la fiche (composant serveur) envoie aux modales du journal ; une ligne de l'Historique porte déjà tout l'engagement.
export type EngagementJournalTarget = Pick<
  EngagementRow,
  "id" | "title" | "contract" | "journal" | "journalFields" | "version"
> & { readonly company: { readonly name: string } | null }

export function journalTargetOf(engagement: EngagementRow): EngagementJournalTarget {
  const { id, title, contract, journal, journalFields, version, company } = engagement
  return {
    id,
    title,
    contract,
    journal,
    journalFields,
    version,
    company: company && { name: company.name },
  }
}
