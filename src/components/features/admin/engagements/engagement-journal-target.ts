import type { EngagementRow } from "@/server/queries/engagements"

// Ce que les modales du journal lisent d'un engagement : la fiche (composant serveur) n'envoie que ce sous-ensemble au client. Les lignes de l'Historique, rendues par un composant client, portent déjà tout l'engagement, `journalFields.details` compris : la ligne ouvre la modale d'édition.
export type EngagementJournalTarget = Pick<
  EngagementRow,
  "id" | "title" | "contract" | "hasJournal" | "journalFields" | "version"
> & { readonly company: { readonly name: string } | null }

export function journalTargetOf(engagement: EngagementRow): EngagementJournalTarget {
  const { id, title, contract, hasJournal, journalFields, version, company } = engagement
  return {
    id,
    title,
    contract,
    hasJournal,
    journalFields,
    version,
    company: company && { name: company.name },
  }
}
