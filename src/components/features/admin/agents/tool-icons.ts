import { Briefcase, Building2, Columns3, FolderKanban, Globe, Search, Wrench } from "lucide-react"

import { BillingIcon, type IconComponent } from "@/lib/icons"
import { assertNever } from "@/lib/assert-never"
import { type AppToolVerb, isAppToolVerb, type McpDomain, parseAppTool } from "@/lib/mcp-domains"

/** Glyphe de l'entrée de menu du domaine. */
const DOMAIN_TOOL_ICONS: Record<McpDomain, IconComponent> = {
  crm: Building2,
  portfolio: FolderKanban,
  missions: Briefcase,
  dev: Columns3,
  comptabilite: BillingIcon,
}

const TOOL_ICONS: ReadonlyMap<string, IconComponent> = new Map(
  Object.entries({
    mcp__jina__search_web: Globe,
    mcp__jina__read_url: Globe,
    WebSearch: Globe,
    WebFetch: Globe,
  } as const satisfies Record<string, IconComponent>),
)

const verbIcon = (verb: AppToolVerb, domain: McpDomain): IconComponent => {
  switch (verb) {
    case "search":
    case "query":
      return Search
    case "fetch":
    case "create":
    case "update":
    case "delete":
    case "upload":
      return DOMAIN_TOOL_ICONS[domain]
    default:
      return assertNever(verb)
  }
}

const appToolIcon = (name: string): IconComponent | undefined => {
  const tool = parseAppTool(name)
  if (tool === null) return undefined

  return isAppToolVerb(tool.verb)
    ? verbIcon(tool.verb, tool.domain)
    : DOMAIN_TOOL_ICONS[tool.domain]
}

/** Glyphes de la maquette (`traceLine`). */
export const toolIcon = (name: string): IconComponent =>
  TOOL_ICONS.get(name) ?? appToolIcon(name) ?? Wrench
