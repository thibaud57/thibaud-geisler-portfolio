import type { DevCardStatus, DevPullRequest, DevPullRequestState } from "@/generated/prisma/client"
import { SLUG_PATTERN } from "@/lib/schemas/slug"

/** Ce que désigne la branche d'une pull request dans le projet de son dépôt. */
export type BranchTarget =
  | { readonly kind: "feature"; readonly featureSlug: string }
  | { readonly kind: "run"; readonly branch: string }
  // La branche d'une session de specs, qui ne porte le travail d'aucune carte.
  | { readonly kind: "documents" }
  | { readonly kind: "none" }

const WORK_BRANCH = /^(?<type>feat|fix|docs)\/(?<slug>.+)$/

export function branchTargetOf(branch: string): BranchTarget {
  const { type, slug } = WORK_BRANCH.exec(branch)?.groups ?? {}
  if (!slug || !SLUG_PATTERN.test(slug)) return { kind: "none" }
  if (type === "docs") return { kind: "documents" }
  return type === "feat" ? { kind: "feature", featureSlug: slug } : { kind: "run", branch }
}

/** Ce que porte une pull request n'est sur `develop` qu'au merge, fermée comprise ; sans elle, rien n'attend. */
export const isAwaitingMerge = (
  pullRequest: { readonly state: DevPullRequestState } | null,
): boolean => pullRequest !== null && pullRequest.state !== "MERGED"

/** Mergée ou fermée : la session qui l'a ouverte ne prend plus de message. */
export const isPullRequestClosed = (
  pullRequest: { readonly state: DevPullRequestState } | null,
): boolean => pullRequest !== null && pullRequest.state !== "OPEN"

/** Vrai pour une carte dont le travail est dans la branche : pas commencée ou faite, elle n'y a rien. */
export const takesPullRequest = (card: DevCardStatus): boolean =>
  card === "EN_COURS" || card === "EN_REVUE"

// `null` : une pull request fermée sans merge laisse ses cartes où elles sont.
const LEADS_TO: Readonly<Record<DevPullRequestState, DevCardStatus | null>> = {
  OPEN: "EN_REVUE",
  MERGED: "FAIT",
  CLOSED: null,
}

/** Où l'état de sa pull request mène une carte. */
export function cardStatusForPullRequest(
  state: DevPullRequestState,
  card: DevCardStatus,
): DevCardStatus {
  return takesPullRequest(card) ? (LEADS_TO[state] ?? card) : card
}

/** Ce que les écrans montrent d'une pull request. */
export type PullRequestSummary = Readonly<Pick<DevPullRequest, "number" | "url" | "state">>

/** « #148 », dans une colonne qui dit déjà de quoi il s'agit. */
export const pullRequestRef = ({ number }: Pick<PullRequestSummary, "number">): string =>
  `#${number}`

/** « PR #148 », là où rien d'autre ne dit qu'il s'agit d'une pull request. */
export const pullRequestName = (pullRequest: Pick<PullRequestSummary, "number">): string =>
  `PR ${pullRequestRef(pullRequest)}`

/** « PR #148 », « PR #148 · fermée » : le lien d'une fiche ou d'un fil. */
export const pullRequestLabel = ({ number, state }: PullRequestSummary): string =>
  `${pullRequestName({ number })}${state === "CLOSED" ? " · fermée" : ""}`

interface PullRequestMoment {
  readonly state: DevPullRequestState
  readonly eventAt: Date
}

/** GitHub date à la seconde : à date égale, seul un autre état est nouveau, jamais après un merge. */
export function isNewPullRequestEvent(
  stored: PullRequestMoment,
  event: PullRequestMoment,
): boolean {
  const elapsed = event.eventAt.getTime() - stored.eventAt.getTime()
  if (elapsed !== 0) return elapsed > 0
  return stored.state !== "MERGED" && event.state !== stored.state
}

const PULL_REQUEST_URL =
  /^https:\/\/github\.com\/(?<repo>[\w.-]+\/[\w.-]+)\/pull\/(?<number>[1-9]\d*)$/

export function parsePullRequestUrl(
  url: string,
): { readonly repo: string; readonly number: number } | null {
  const { repo, number } = PULL_REQUEST_URL.exec(url)?.groups ?? {}
  return repo && number ? { repo, number: Number(number) } : null
}
