const TOOL_LABELS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    mcp__crm__crm_search: "Recherche dans le CRM",
    mcp__crm__crm_fetch: "Lecture d'une fiche",
    mcp__crm__crm_create: "Écriture dans le CRM",
    mcp__crm__crm_update: "Écriture dans le CRM",
    mcp__crm__crm_query: "Liste de fiches",
    mcp__crm__crm_fetch_company_logo: "Logo de l'entreprise",
    mcp__jina__search_web: "Recherche web",
    mcp__jina__read_url: "Lecture d'une page",
    WebSearch: "Recherche web",
    WebFetch: "Lecture d'une page",
  } as const),
)

/** Le nom brut s'affiche tel quel pour un outil encore inconnu : l'étape reste visible dans le fil. */
export const toolLabel = (name: string): string => TOOL_LABELS.get(name) ?? name
