import { assertNever } from "@/lib/assert-never"
import { type AppToolVerb, isAppToolVerb, type McpDomain, parseAppTool } from "@/lib/mcp-domains"

const MCP_DOMAIN_PLACES: Record<McpDomain, string> = {
  crm: "le CRM",
  portfolio: "le portfolio",
  missions: "le suivi de mission",
  dev: "le suivi de développement",
  comptabilite: "la comptabilité",
}

const TOOL_LABELS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    mcp__crm__crm_fetch_company_logo: "Logo de l'entreprise",
    mcp__jina__search_web: "Recherche web",
    mcp__jina__read_url: "Lecture d'une page",
    WebSearch: "Recherche web",
    WebFetch: "Lecture d'une page",
  } as const),
)

const verbLabel = (verb: AppToolVerb, place: string): string => {
  switch (verb) {
    case "search":
      return `Recherche dans ${place}`
    case "fetch":
      return "Lecture d'une fiche"
    case "query":
      return "Liste de fiches"
    case "create":
    case "update":
      return `Écriture dans ${place}`
    case "delete":
      return `Suppression dans ${place}`
    case "upload":
      return `Dépôt dans ${place}`
    default:
      return assertNever(verb)
  }
}

const appLabel = (name: string): string | undefined => {
  const tool = parseAppTool(name)

  return tool !== null && isAppToolVerb(tool.verb)
    ? verbLabel(tool.verb, MCP_DOMAIN_PLACES[tool.domain])
    : undefined
}

/** Le nom brut s'affiche tel quel pour un outil ou un verbe encore inconnu : l'étape reste visible dans le fil. */
export const toolLabel = (name: string): string => TOOL_LABELS.get(name) ?? appLabel(name) ?? name
