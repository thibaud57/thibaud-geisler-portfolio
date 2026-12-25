import "server-only"

import type { FeatureOut } from "@/generated/agent-os/types.gen"
import {
  repoFeaturesOf,
  trackedFeaturesOf,
  type FeatureCard,
  type RepoFeature,
  type TrackedFeature,
} from "@/lib/dev/features"
import { logger } from "@/lib/logger"
import { listFeatures, listRepoSpecs } from "@/server/agent-os/client"
import { agentOsErrorLogFields } from "@/server/agent-os/errors"
import { createReadStore, type ReadEntries } from "@/server/read-store"
import { fail, ok, type DomainResult } from "@/server/result"

export type BrainstormError = { code: "no_brainstorm" } | { code: "unavailable" }

/** Les features de la BRAINSTORM du dépôt `owner/name`, un dépôt qui n'en a pas distinct d'une lecture en échec. */
export async function readBrainstormFeatures(
  repo: string,
): Promise<DomainResult<readonly FeatureOut[], BrainstormError>> {
  const listed = await listFeatures(repo)
  if (listed.ok) return ok(listed.value)

  const { error } = listed
  if (error.code === "rejected" && error.reason === "brainstorm_not_found") {
    return fail({ code: "no_brainstorm" })
  }
  logger.warn({ event: "dev_repo:features_unread", ...agentOsErrorLogFields(error) })
  return fail({ code: "unavailable" })
}

/** `null` : la lecture du dépôt a échoué. */
export type RepoFeaturesRead = readonly RepoFeature[] | null

/** La BRAINSTORM et les specs d'un dépôt, croisées. */
async function loadRepoFeatures(repo: string): Promise<RepoFeaturesRead> {
  const [brainstorm, specs] = await Promise.all([readBrainstormFeatures(repo), listRepoSpecs(repo)])
  if (!specs.ok) {
    logger.warn({ event: "dev_repo:specs_unread", ...agentOsErrorLogFields(specs.error) })
  }

  if (!specs.ok || (!brainstorm.ok && brainstorm.error.code === "unavailable")) return null

  // Sans BRAINSTORM, les specs restent visibles, sans feature.
  return repoFeaturesOf(brainstorm.ok ? brainstorm.value : [], specs.value)
}

// Hors de `'use cache'` (rule nextjs/rendering-caching). Sur `globalThis` : une page et le webhook peuvent charger ce
// module dans deux graphes distincts.
const shared = globalThis as unknown as { repoFeatureReads?: ReadEntries<RepoFeaturesRead> }

shared.repoFeatureReads ??= new Map()

const reads = createReadStore(shared.repoFeatureReads, {
  ttlMs: 60 * 60_000,
  keeps: (features) => features !== null,
})

// GitHub ignore la casse d'un nom de dépôt.
const keyOf = (repo: string): string => repo.toLowerCase()

/** La lecture d'un dépôt, gardée une heure quand elle aboutit. */
export const readRepoFeatures = (repo: string): Promise<RepoFeaturesRead> =>
  reads.read(keyOf(repo), () => loadRepoFeatures(repo))

/** Après un merge : la lecture suivante du dépôt repart de GitHub. */
export const forgetRepoFeatures = (repo: string): void => {
  reads.forget(keyOf(repo))
}

/** Les features du dépôt suivies par les cartes du projet, `null` quand la lecture a échoué. */
export async function readTrackedFeatures(
  repo: string,
  cards: readonly FeatureCard[] | Promise<readonly FeatureCard[]>,
): Promise<readonly TrackedFeature[] | null> {
  const [read, own] = await Promise.all([readRepoFeatures(repo), cards])
  return read === null ? null : trackedFeaturesOf(read, own)
}
