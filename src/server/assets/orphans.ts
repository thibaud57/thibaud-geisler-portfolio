import "server-only"
import { DeleteObjectCommand } from "@aws-sdk/client-s3"

import { isHardcodedAssetKey } from "@/lib/asset-keys"
import { logger } from "@/lib/logger"
import { resolveBucket } from "@/server/assets/buckets"
import { validateAssetPath } from "@/server/assets/serve-asset"
import { loadAssetReferences, matchAssetUsage } from "@/server/queries/assets"

interface ProjectAssetSource {
  coverFilename: string | null
  caseStudyMarkdownFr: string | null
  caseStudyMarkdownEn: string | null
}

// Clés `projets/{client,personal}/<slug>/<fichier>` (4 segments, ADR-011) citées dans un texte.
const CITED_PROJECT_KEY =
  /projets\/(?:client|personal)\/[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*/g

// Un point final de phrase colle au nom de fichier : une clé se termine par son extension.
const trailingPunctuation = (key: string) => key.replace(/[._-]+$/, "")

export function assetKeysOf(project: ProjectAssetSource): string[] {
  const cited = [project.caseStudyMarkdownFr, project.caseStudyMarkdownEn].flatMap((markdown) =>
    (markdown?.match(CITED_PROJECT_KEY) ?? []).map(trailingPunctuation),
  )
  return [...new Set([project.coverFilename, ...cited].filter((key) => key !== null))]
}

// Après le commit, l'enregistrement est déjà modifié : un échec ici laisse au pire des fichiers orphelins.
async function findOrphans(candidates: readonly string[]): Promise<string[]> {
  try {
    const usage = matchAssetUsage(await loadAssetReferences(), candidates)
    return candidates.filter((key) => usage.get(key)?.length === 0)
  } catch (err) {
    logger.warn({ err, event: "asset:orphan_delete_failed" })
    return []
  }
}

// À appeler après le commit de la suppression : les références se lisent dans l'état final.
export async function discardOrphanAssets(keys: readonly string[]): Promise<string[]> {
  // Une clé stockée n'est pas fiable : seule une clé de forme stricte (sans `..`) atteint R2.
  const candidates = keys.filter(
    (key) => validateAssetPath(key.split("/")).ok && !isHardcodedAssetKey(key),
  )
  if (candidates.length === 0) return []

  const outcomes = await Promise.all(
    (await findOrphans(candidates)).map(async (key) => {
      const { client, bucket } = resolveBucket(key)
      try {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
        return key
      } catch (err) {
        logger.warn({ err, event: "asset:orphan_delete_failed", key })
        return null
      }
    }),
  )
  return outcomes.filter((key) => key !== null)
}

// Un même fichier redéposé reste référencé : seule une clé remplacée par une autre devient candidate.
export async function discardReplaced(previous: string | null, next: string): Promise<string[]> {
  return previous === null || previous === next ? [] : discardOrphanAssets([previous])
}
