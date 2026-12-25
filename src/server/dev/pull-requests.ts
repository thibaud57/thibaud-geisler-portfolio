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
  parsePullRequestUrl,
} from "@/lib/dev/pull-requests"
import { prisma } from "@/lib/prisma"
import type { AgentOsRun } from "@/server/agent-os/client"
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

/** La pull request que rend un run terminé sur sa `branch`, `null` sans elle. */
export function pullRequestFactOf(run: AgentOsRun, branch: string): PullRequestFact | null {
  const { pr_url: url } = run
  if (url === null || run.status !== "done") return null

  const pullRequest = parsePullRequestUrl(url)
  if (pullRequest === null) return null
  return {
    ...pullRequest,
    url,
    branch,
    state: "OPEN",
    // Le départ du run, pas sa fin : un merge survenu entre les deux, reçu après cette lecture, passe encore.
    eventAt: new Date(run.created_at),
  }
}

/** Les cartes « Backlog » dont la spec arrive sur `develop` passent « Prêt ». */
export async function readySpecCardsIn(
  tx: Prisma.TransactionClient,
  cards: Prisma.DevCardWhereInput,
): Promise<void> {
  await tx.devCard.updateMany({ where: { ...cards, status: "BACKLOG" }, data: { status: "PRET" } })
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

export interface RecordedPullRequest {
  readonly recording: PullRequestRecording
  /** La ligne de la pull request, même connue dans un état plus avancé ; `null` quand rien n'en est gardé. */
  readonly pullRequestId: string | null
}

async function cardsOf(
  tx: Prisma.TransactionClient,
  projectId: string,
  target: Exclude<BranchTarget, { kind: "none" | "documents" }>,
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
 * une retouche finie après le merge rouvrirait la pull request. Une branche `docs/…` ne porte le travail d'aucune
 * carte : au merge, seules celles des specs de ses sessions avancent.
 */
export async function recordPullRequestIn(
  tx: Prisma.TransactionClient,
  project: { readonly id: string; readonly repo: string | null },
  { repo, number, url, branch, state, eventAt }: PullRequestFact,
  source: "webhook" | "run",
): Promise<RecordedPullRequest> {
  // Un dépôt que le projet a quitté peut être celui d'un autre, dont le verrou n'est pas tenu.
  if (project.repo?.toLowerCase() !== repo.toLowerCase()) {
    return { recording: ignored("repo_not_followed"), pullRequestId: null }
  }

  const target = branchTargetOf(branch)
  if (target.kind === "none") return { recording: ignored("no_card"), pullRequestId: null }

  const identity = { projectId: project.id, repo: repo.toLowerCase(), number }
  const key = { projectId_repo_number: identity }
  const stored = await tx.devPullRequest.findUnique({
    where: key,
    select: { id: true, state: true, eventAt: true },
  })
  const read = { url, branch, state, eventAt }
  const isNews =
    stored === null ||
    (source === "run" ? stored.state === "OPEN" : isNewPullRequestEvent(stored, read))
  if (!isNews) return { recording: ignored("outdated"), pullRequestId: stored.id }

  const linkable =
    target.kind === "documents"
      ? null
      : ({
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
        } satisfies Prisma.DevCardWhereInput)
  if (linkable && stored === null && (await tx.devCard.count({ where: linkable })) === 0) {
    return { recording: ignored("no_card"), pullRequestId: null }
  }

  const { id: pullRequestId } = await tx.devPullRequest.upsert({
    where: key,
    create: { ...read, ...identity },
    update: source === "run" ? {} : read,
    select: { id: true },
  })
  if (linkable) await tx.devCard.updateMany({ where: linkable, data: { pullRequestId } })

  if (source === "webhook" || stored === null) {
    // Sans écriture inutile : `updatedAt` est la version du formulaire.
    for (const from of DEV_CARD_STATUSES) {
      const to = cardStatusForPullRequest(state, from)
      if (to === from) continue
      await tx.devCard.updateMany({ where: { pullRequestId, status: from }, data: { status: to } })
    }
  }
  if (source === "webhook" && state === "MERGED") {
    await readySpecCardsIn(tx, { specSession: { pullRequestId } })
  }
  const cards = await tx.devCard.count({ where: { pullRequestId } })
  return { recording: { kind: "recorded", cards }, pullRequestId }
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
    if (project === null) return ignored("repo_not_followed")
    const { recording } = await recordPullRequestIn(tx, project, fact, "webhook")
    return recording
  })
}
