import { describe, expect, it } from "vitest"

import {
  branchTargetOf,
  cardStatusForPullRequest,
  isAwaitingMerge,
  parsePullRequestUrl,
  takesPullRequest,
} from "./pull-requests"

describe("branchTargetOf", () => {
  it.each([
    ["feat/alertes", { kind: "feature", featureSlug: "alertes" }],
    ["feat/alertes-email", { kind: "feature", featureSlug: "alertes-email" }],
    ["fix/alerte-envoyee-deux-fois", { kind: "run", branch: "fix/alerte-envoyee-deux-fois" }],
    ["feat/alertes/essai", { kind: "none" }],
    ["feat/", { kind: "none" }],
    ["fix/", { kind: "none" }],
    ["develop", { kind: "none" }],
    ["docs/", { kind: "none" }],
    ["docs/alertes/essai", { kind: "none" }],
  ] as const)("reads the branch %s", (branch, target) => {
    expect(branchTargetOf(branch)).toEqual(target)
  })

  it.each(["docs/specs-alertes", "docs/architecture-alertes"])(
    "records %s without card",
    (branch) => {
      const result = branchTargetOf(branch)

      expect(result).toEqual({ kind: "documents" })
    },
  )
})

describe("isAwaitingMerge", () => {
  it.each([
    { pullRequest: "an open one", given: { state: "OPEN" as const }, awaiting: true },
    { pullRequest: "a closed one", given: { state: "CLOSED" as const }, awaiting: true },
    { pullRequest: "a merged one", given: { state: "MERGED" as const }, awaiting: false },
    { pullRequest: "none", given: null, awaiting: false },
  ])("says what a pull request keeps out of develop: $pullRequest", ({ given, awaiting }) => {
    const result = isAwaitingMerge(given)

    expect(result).toBe(awaiting)
  })
})

describe("takesPullRequest", () => {
  it.each([
    ["BACKLOG", false],
    ["PRET", false],
    ["EN_COURS", true],
    ["EN_REVUE", true],
    ["FAIT", false],
  ] as const)("answers for a card %s", (status, taken) => {
    expect(takesPullRequest(status)).toBe(taken)
  })
})

describe("cardStatusForPullRequest", () => {
  it.each([
    ["OPEN", "BACKLOG", "BACKLOG"],
    ["OPEN", "PRET", "PRET"],
    ["OPEN", "EN_COURS", "EN_REVUE"],
    ["OPEN", "EN_REVUE", "EN_REVUE"],
    ["OPEN", "FAIT", "FAIT"],
    ["MERGED", "BACKLOG", "BACKLOG"],
    ["MERGED", "PRET", "PRET"],
    ["MERGED", "EN_COURS", "FAIT"],
    ["MERGED", "EN_REVUE", "FAIT"],
    ["MERGED", "FAIT", "FAIT"],
    ["CLOSED", "BACKLOG", "BACKLOG"],
    ["CLOSED", "PRET", "PRET"],
    ["CLOSED", "EN_COURS", "EN_COURS"],
    ["CLOSED", "EN_REVUE", "EN_REVUE"],
    ["CLOSED", "FAIT", "FAIT"],
  ] as const)("moves a card under a pull request %s from %s to %s", (state, card, next) => {
    expect(cardStatusForPullRequest(state, card)).toBe(next)
  })
})

describe("parsePullRequestUrl", () => {
  it("reads the repository and the number", () => {
    expect(parsePullRequestUrl("https://github.com/acme/agent-veille/pull/148")).toEqual({
      repo: "acme/agent-veille",
      number: 148,
    })
  })

  it.each([
    "https://github.com/acme/agent-veille/issues/148",
    "https://example.com/acme/agent-veille/pull/148",
    "https://github.com/acme/agent-veille/pull/148/files",
    "acme/agent-veille#148",
  ])("refuses %s", (url) => {
    expect(parsePullRequestUrl(url)).toBeNull()
  })
})
