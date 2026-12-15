import "server-only"

import type { McpDomain } from "@/lib/mcp-domains"

import type { ToolText } from "./entity-definition"

// Le texte de `_upload` d'un domaine : la consigne commune en deux temps (taille et types acceptés : `upload-tool.ts`).
export function uploadTextOf({
  prefix,
  subject,
}: {
  prefix: McpDomain
  // Ce qui reçoit le fichier, avec son article (« the portfolio »).
  subject: string
}): ToolText {
  return {
    title: `Upload a file to ${subject}`,
    description: `Upload a local file to ${subject}, in two steps. This tool checks the target and returns { uploadUrl, expiresAt, maxBytes, command }: run command on the file within ten minutes, once. The upload attaches the file to its target, so no other tool call is needed. A ticket serves one upload only: if the upload is refused, call ${prefix}_upload again. Only call it once the owner's proposal names the target and the local file.`,
  }
}
