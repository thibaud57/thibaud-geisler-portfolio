import "server-only"

import { parseJsonOrUndefined } from "@/lib/json"
import {
  followedPullRequestActionSchema,
  pullRequestEventSchema,
  webhookActionSchema,
} from "@/lib/schemas/github-webhook"
import type { PullRequestFact } from "@/server/dev/pull-requests"

// Merger vers une autre branche ne livre rien.
const DELIVERY_BRANCHES = ["develop", "main"] as const

export type PullRequestEvent =
  | { readonly kind: "fact"; readonly fact: PullRequestFact }
  | { readonly kind: "ignored"; readonly reason: "event" | "action" | "fork" | "base_branch" }
  | { readonly kind: "unreadable" }

/** Réduit un événement signé à ce que l'app en retient. `event` : l'en-tête `X-GitHub-Event`. */
export function readPullRequestEvent(event: string | null, bytes: Uint8Array): PullRequestEvent {
  const body = parseJsonOrUndefined(new TextDecoder().decode(bytes))
  if (body === undefined) return { kind: "unreadable" }
  if (event !== "pull_request") return { kind: "ignored", reason: "event" }

  const announced = webhookActionSchema.safeParse(body)
  if (!announced.success) return { kind: "unreadable" }
  if (!followedPullRequestActionSchema.safeParse(announced.data.action).success) {
    return { kind: "ignored", reason: "action" }
  }

  const parsed = pullRequestEventSchema.safeParse(body)
  if (!parsed.success) return { kind: "unreadable" }

  const {
    action,
    pull_request: { number, html_url: url, merged, updated_at: eventAt, head, base },
  } = parsed.data
  // Sur un dépôt public, n'importe qui ouvre une pull request depuis son fork.
  if (head.repo?.full_name !== base.repo.full_name) return { kind: "ignored", reason: "fork" }
  if (!DELIVERY_BRANCHES.some((branch) => branch === base.ref)) {
    return { kind: "ignored", reason: "base_branch" }
  }

  const closedState = merged ? "MERGED" : "CLOSED"
  return {
    kind: "fact",
    fact: {
      repo: base.repo.full_name,
      number,
      url,
      branch: head.ref,
      state: action === "closed" ? closedState : "OPEN",
      eventAt,
    },
  }
}
