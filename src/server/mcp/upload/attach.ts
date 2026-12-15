import "server-only"

import { discardOrphanAssets } from "@/server/assets/orphans"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

// Seul `store` connaît la clé écrite : si la fiche a disparu entre-temps, l'objet qu'il vient d'écrire part avec elle.
export async function attachOrDiscard<T>(
  key: string,
  attach: () => Promise<DomainResult<T, NotFound>>,
): Promise<DomainResult<T, { code: "target_gone" }>> {
  const attached = await attach()
  if (attached.ok) return ok(attached.value)

  await discardOrphanAssets([key])
  return fail({ code: "target_gone" })
}

// Le ticket n'est émis qu'après `check` : une cible illisible au PUT trahit un bug, pas un cas d'usage.
export function resolvedOrThrow<T extends object>(resolution: { message: string } | T): T {
  if ("message" in resolution) throw new Error(resolution.message)
  return resolution
}
