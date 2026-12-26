import type { PullRequestFact } from "@/server/dev/pull-requests"

export const pullRequestFact = (overrides: Partial<PullRequestFact> = {}): PullRequestFact => ({
  repo: "acme/agent-veille",
  number: 148,
  url: "https://github.com/acme/agent-veille/pull/148",
  branch: "feat/alertes",
  state: "OPEN",
  eventAt: new Date("2027-01-05T10:00:00Z"),
  ...overrides,
})
