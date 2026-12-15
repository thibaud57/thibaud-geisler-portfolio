import "server-only"

import { MAX_ASSET_MEBIBYTES } from "@/lib/asset-keys"
import type { McpDomain } from "@/lib/mcp-domains"

import type { ToolText } from "./entity-definition"

// Le texte de `_upload` d'un domaine : la consigne commune en deux temps, puis les types que ses cibles acceptent.
export function uploadTextOf({
  prefix,
  subject,
  acceptedTypes,
}: {
  prefix: McpDomain
  // Ce qui reçoit le fichier, avec son article (« the portfolio »).
  subject: string
  // Types acceptés par l'ensemble des cibles, en prose (« png, jpeg or webp »).
  acceptedTypes: string
}): ToolText {
  return {
    title: `Upload a file to ${subject}`,
    description: `Upload a local file to ${subject}, in two steps. This tool checks the target and returns { uploadUrl, expiresAt, maxBytes, command }: run command on the file within ten minutes, once. The upload attaches the file to its target, so no other tool call is needed. A ticket serves one upload only: if the upload is refused, call ${prefix}_upload again. Only call it once the owner's proposal names the target and the local file. At most ${MAX_ASSET_MEBIBYTES} MiB, ${acceptedTypes}.`,
  }
}
