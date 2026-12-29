import { isOneOf } from "@/lib/is-one-of"

// Sans server-only : le formulaire de création de clé l'importe côté client
export const MCP_DOMAINS = [
  "crm",
  "portfolio",
  "missions",
  "dev",
  "comptabilite",
  "finances",
] as const

export type McpDomain = (typeof MCP_DOMAINS)[number]

export const MCP_DOMAIN_LABELS: Record<McpDomain, string> = {
  crm: "CRM",
  portfolio: "Portfolio",
  missions: "Missions",
  dev: "Dev",
  comptabilite: "Comptabilité",
  finances: "Finances",
}

export const MCP_DOMAIN_OPTIONS = MCP_DOMAINS.map((value) => ({
  value,
  label: MCP_DOMAIN_LABELS[value],
}))

export function isMcpDomain(value: string): value is McpDomain {
  return isOneOf(MCP_DOMAINS, value)
}

// Les verbes communs à tous les domaines : un autre verbe (`fetch_company_logo`) est propre à son outil.
export const APP_TOOL_VERBS = [
  "search",
  "fetch",
  "query",
  "create",
  "update",
  "delete",
  "upload",
] as const

export type AppToolVerb = (typeof APP_TOOL_VERBS)[number]

export function isAppToolVerb(value: string): value is AppToolVerb {
  return isOneOf(APP_TOOL_VERBS, value)
}

// Un outil d'un domaine de l'app se nomme `mcp__<domaine>__<domaine>_<verbe>`
const APP_TOOL_PATTERN = /^mcp__([a-z0-9-]+)__\1_([a-z_]+)$/

export function parseAppTool(name: string): { domain: McpDomain; verb: string } | null {
  const [, domain, verb] = APP_TOOL_PATTERN.exec(name) ?? []

  return domain !== undefined && verb !== undefined && isMcpDomain(domain) ? { domain, verb } : null
}

/** Verbe commun d'un outil de l'app, `null` pour un verbe propre à son outil ou un outil hors de l'app. */
export function appVerbOf(name: string): AppToolVerb | null {
  const verb = parseAppTool(name)?.verb

  return verb !== undefined && isAppToolVerb(verb) ? verb : null
}
