import "server-only"

import type { McpDomain } from "@/lib/mcp-domains"

import { docsOf } from "./domain-tools"
import type { ToolDocs, ToolText } from "./entity-definition"

// Le texte de `_delete` d'un domaine : la consigne commune, les règles propres à chaque entité (`docs.delete`), puis la règle du domaine s'il en a une.
export function deleteTextOf({
  prefix,
  recordNoun,
  entities,
  domainRule = "",
}: {
  prefix: McpDomain
  recordNoun: string
  entities: readonly { docs: ToolDocs }[]
  domainRule?: string
}): ToolText {
  return {
    title: `Delete a ${recordNoun}`,
    description: `Delete a ${recordNoun} for good. Call ${prefix}_search or ${prefix}_query first, then pass its id and its exact name as label: the call is refused, and nothing is deleted, when the name differs. Only call it once the owner's proposal names this record (its name and its id). ${domainRule}${docsOf(entities, ({ delete: remove }) => remove).join(" ")} Returns { deleted: { entity, id, label }, cascade }, where cascade lists what went with the record ([{ entity, ids }], empty when nothing did).`,
  }
}
