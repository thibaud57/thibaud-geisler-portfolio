import { Building2, Globe, Search, Wrench } from "lucide-react"

import type { IconComponent } from "@/lib/icons"

const TOOL_ICONS: ReadonlyMap<string, IconComponent> = new Map(
  Object.entries({
    mcp__crm__crm_search: Search,
    mcp__crm__crm_fetch: Building2,
    mcp__crm__crm_create: Building2,
    mcp__crm__crm_update: Building2,
    mcp__crm__crm_query: Search,
    mcp__crm__crm_fetch_company_logo: Building2,
    mcp__jina__search_web: Globe,
    mcp__jina__read_url: Globe,
    WebSearch: Globe,
    WebFetch: Globe,
  } as const satisfies Record<string, IconComponent>),
)

/** Glyphes de la maquette (`traceLine`) ; un outil inconnu prend la clé à molette. */
export const toolIcon = (name: string): IconComponent => TOOL_ICONS.get(name) ?? Wrench
