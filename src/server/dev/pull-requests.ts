import "server-only"

import type { DevPullRequestState, Prisma } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { DEV_CARD_STATUSES } from "@/lib/dev/dev-cards"
import {
  branchTargetOf,
  cardStatusForPullRequest,
  isNewPullRequestEvent,
  takesPullRequest,
  type BranchTarget,
} from "@/lib/dev/pull-requests"
import { prisma } from "@/lib/prisma"
import { lockRow } from "@/server/record-version"

import { sameRepo } from "./repos"

export interface PullRequestFact {
  readonly repo: string
  readonly number: number
  readonly url: string
  readonly branch: string
  readonly state: DevPullRequestState
  readonly eventAt: Date
}

export type PullRequestRecording =
  | { readonly kind: "recorded"; readonly cards: number }
  | {
      readonly kind: "ignored"
      readonly reason: "repo_not_followed" | "no_card" | "outdated"
    }

const ignored = (
  reason: Extract<PullRequestRecording, { kind: "ignored" }>["reason"],
): PullRequestRecording => ({ kind: "ignored", reason })

async function cardsOf(
  tx: Prisma.TransactionClient,
  projectId: string,
  target: Exclude<BranchTarget, { kind: "none" }>,
): Promise<Prisma.DevCardWhereInput> {
  switch (target.kind) {
    case "feature":
      // La barre oblique ferme le nom : `alertes` ne prend pas les cartes de `alertes-email`.
      return { subproject: { startsWith: `${target.featureSlug}/` } }
    case "run": {
      // Deux cartes de même titre donnent la même branche : elle est à la dernière qui l'a lancée.
      const run = await tx.devCardRun.findFirst({
        where: { type: "CORRECTION", branch: target.branch, card: { projectId } },
        orderBy: { runCreatedAt: "desc" },
        select: { cardId: true },
      })
      return { id: { in: run ? [run.cardId] : [] } }
    }
    default:
      return assertNever(target)
  }
}

/**
 * Enregistre une pull request, la rattache aux cartes de sa branche et les avance, dans la transaction de
 * l'appelant, qui tient le verrou de `project`. La fin d'un run crée ou rattache, sans changer un état déjà connu :
 * une retouche finie après le merge rouvrirait la pull request.
 */
export async function recordPullRequestIn(
  tx: Prisma.TransactionClient,
  project: { readonly id: string; readonly repo: string | null },
  { repo, number, url, branch, state, eventAt }: PullRequestFact,
  source: "webhook" | "run",
): Promise<PullRequestRecording> {
  // Un dépôt que le projet a quitté peut être celui d'un autre, dont le verrou n'est pas tenu.
  if (project.repo?.toLowerCase() !== repo.toLowerCase()) return ignored("repo_not_followed")

  const target = branchTargetOf(branch)
  if (target.kind === "none") return ignored("no_card")

  const identity = { projectId: project.id, repo: repo.toLowerCase(), number }
  const key = { projectId_repo_number: identity }
  const stored = await tx.devPullRequest.findUnique({
    where: key,
    select: { state: true, eventAt: true },
  })
  const read = { url, branch, state, eventAt }
  const isNews =
    stored === null ||
    (source === "run" ? stored.state === "OPEN" : isNewPullRequestEvent(stored, read))
  if (!isNews) return ignored("outdated")

  const linkable = {
    ...(await cardsOf(tx, project.id, target)),
    projectId: project.id,
    status: { in: DEV_CARD_STATUSES.filter(takesPullRequest) },
    // Une carte garde la dernière : l'événement d'une plus ancienne ne la lui reprend que si la dernière est fermée.
    OR: [
      { pullRequestId: null },
      { pullRequest: { repo: { not: identity.repo } } },
      { pullRequest: { number: { lt: number } } },
      ...(state === "CLOSED" ? [] : [{ pullRequest: { state: "CLOSED" as const } }]),
    ],
  } satisfies Prisma.DevCardWhereInput
  if (stored === null && (await tx.devCard.count({ where: linkable })) === 0) {
    return ignored("no_card")
  }

  const { id: pullRequestId } = await tx.devPullRequest.upsert({
    where: key,
    create: { ...read, ...identity },
    update: source === "run" ? {} : read,
    select: { id: true },
  })
  await tx.devCard.updateMany({ where: linkable, data: { pullRequestId } })

  if (source === "webhook" || stored === null) {
    // Sans écriture inutile : `updatedAt` est la version du formulaire.
    for (const from of DEV_CARD_STATUSES) {
      const to = cardStatusForPullRequest(state, from)
      if (to === from) continue
      await tx.devCard.updateMany({ where: { pullRequestId, status: from }, data: { status: to } })
    }
  }
  return { kind: "recorded", cards: await tx.devCard.count({ where: { pullRequestId } }) }
}

/** Un événement de GitHub, dans sa propre transaction. */
export function recordPullRequest(fact: PullRequestFact): Promise<PullRequestRecording> {
  return prisma.$transaction(async (tx) => {
    const found = await tx.devProject.findFirst({
      where: { repo: sameRepo(fact.repo) },
      select: { id: true },
    })
    if (found === null) return ignored("repo_not_followed")

    await lockRow(tx, "DevProject", found.id)
    // Relu sous le verrou : le projet a pu changer de dépôt ou disparaître.
    const project = await tx.devProject.findUnique({
      where: { id: found.id },
      select: { id: true, repo: true },
    })
    return project === null
      ? ignored("repo_not_followed")
      : recordPullRequestIn(tx, project, fact, "webhook")
  })
}
