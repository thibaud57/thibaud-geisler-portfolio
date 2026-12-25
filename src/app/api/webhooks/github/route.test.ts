import { createHmac } from "node:crypto"

import { revalidatePath } from "next/cache"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { SECRET, log } = vi.hoisted(() => ({
  SECRET: "webhook-secret-fictif-de-32-caracteres",
  log: { info: vi.fn(), warn: vi.fn() },
}))
vi.mock("@/env", () => ({
  env: { GITHUB_WEBHOOK_SECRET: SECRET, IP_HASH_SALT: "sel-fictif-de-test" },
}))
vi.mock("@/lib/logger", () => ({ logger: { child: () => log } }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/dev/repo-features", () => ({ forgetRepoFeatures: vi.fn() }))
vi.mock("@/server/dev/pull-requests", () => ({ recordPullRequest: vi.fn() }))

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { rateLimiter } from "@/lib/rate-limiter"
import { recordPullRequest } from "@/server/dev/pull-requests"
import { forgetRepoFeatures } from "@/server/dev/repo-features"

import { POST } from "./route"

const REPO = "acme/agent-veille"

const pullRequestEvent = (
  action = "opened",
  pullRequest: Record<string, unknown> = {},
): Record<string, unknown> => ({
  action,
  pull_request: {
    number: 148,
    html_url: `https://github.com/${REPO}/pull/148`,
    merged: false,
    updated_at: "2027-01-05T10:00:00Z",
    head: { ref: "feat/alertes", repo: { full_name: REPO } },
    base: { ref: "develop", repo: { full_name: REPO } },
    ...pullRequest,
  },
})

const signatureOf = (body: string, secret = SECRET) =>
  `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`

function delivery(
  payload: unknown,
  {
    event = "pull_request",
    body = JSON.stringify(payload),
    signature = signatureOf(body),
    headers = {},
  }: {
    event?: string
    body?: string
    signature?: string | null
    headers?: Record<string, string>
  } = {},
) {
  return new NextRequest("http://localhost:3000/api/webhooks/github", {
    method: "POST",
    body,
    headers: {
      "x-github-event": event,
      ...(signature === null ? {} : { "x-hub-signature-256": signature }),
      ...headers,
    },
  })
}

beforeEach(() => {
  rateLimiter.reset()
  vi.mocked(recordPullRequest).mockResolvedValue({ kind: "recorded", cards: 2 })
})

describe("POST /api/webhooks/github", () => {
  it("records a signed pull request event", async () => {
    const response = await POST(delivery(pullRequestEvent()))

    expect(response.status).toBe(204)
    expect(recordPullRequest).toHaveBeenCalledWith({
      repo: REPO,
      number: 148,
      url: `https://github.com/${REPO}/pull/148`,
      branch: "feat/alertes",
      state: "OPEN",
      eventAt: new Date("2027-01-05T10:00:00Z"),
    })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
    expect(log.info).toHaveBeenCalledWith({
      event: "github_webhook:received",
      repo: REPO,
      number: 148,
      cards: 2,
    })
  })

  it.each([
    ["opened", false, "OPEN"],
    ["reopened", false, "OPEN"],
    ["closed", false, "CLOSED"],
    ["closed", true, "MERGED"],
  ])("reads the action %s, merged %s, as %s", async (action, merged, state) => {
    await POST(delivery(pullRequestEvent(action, { merged })))

    expect(vi.mocked(recordPullRequest).mock.calls[0]?.[0].state).toBe(state)
  })

  it("answers 204 without refreshing the screens for an event the domain ignores", async () => {
    vi.mocked(recordPullRequest).mockResolvedValue({ kind: "ignored", reason: "outdated" })

    const response = await POST(delivery(pullRequestEvent()))

    expect(response.status).toBe(204)
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(log.info).toHaveBeenCalledWith({
      event: "github_webhook:ignored",
      reason: "outdated",
      repo: REPO,
      number: 148,
    })
  })

  it.each([
    { kind: "recorded", cards: 2 } as const,
    { kind: "ignored", reason: "no_card" } as const,
    { kind: "ignored", reason: "outdated" } as const,
  ])(
    "refreshes the features of the repository at a merge, card or not: $kind",
    async (recording) => {
      vi.mocked(recordPullRequest).mockResolvedValue(recording)

      await POST(delivery(pullRequestEvent("closed", { merged: true })))

      expect(forgetRepoFeatures).toHaveBeenCalledWith(REPO)
    },
  )

  it("forgets the features of a merged repository even when the write fails", async () => {
    vi.mocked(recordPullRequest).mockRejectedValue(new Error("database down"))

    const response = POST(delivery(pullRequestEvent("closed", { merged: true })))

    await expect(response).rejects.toThrow("database down")
    expect(forgetRepoFeatures).toHaveBeenCalledWith(REPO)
  })

  it.each(["opened", "closed"])(
    "refreshes nothing for a pull request closed without merge or still open: %s",
    async (action) => {
      await POST(delivery(pullRequestEvent(action)))

      expect(forgetRepoFeatures).not.toHaveBeenCalled()
    },
  )

  it.each([
    ["without signature", null],
    ["signed with another secret", signatureOf("{ not json", "another-secret")],
  ])("answers 401 before parsing the body, %s", async (_name, signature) => {
    const parse = vi.spyOn(JSON, "parse")

    const response = await POST(delivery(null, { body: "{ not json", signature }))

    expect(response.status).toBe(401)
    expect(await response.text()).toBe("")
    expect(parse).not.toHaveBeenCalled()
    expect(recordPullRequest).not.toHaveBeenCalled()
    parse.mockRestore()
  })

  it.each([
    ["announced", { "content-length": String(2 * 1024 * 1024) }, "{}"],
    ["not announced", {}, "x".repeat(1024 * 1024 + 1)],
  ])("refuses a body over 1 MiB, %s", async (_name, headers, body) => {
    const response = await POST(delivery(null, { body, headers }))

    expect(response.status).toBe(413)
    expect(recordPullRequest).not.toHaveBeenCalled()
  })

  it("limits the rate by address", async () => {
    const from = (ip: string) => ({ headers: { "x-forwarded-for": ip } })
    for (let sent = 0; sent < 120; sent++)
      await POST(delivery({}, { event: "ping", ...from("192.0.2.1") }))

    const refused = await POST(delivery(pullRequestEvent(), from("192.0.2.1")))
    const other = await POST(delivery(pullRequestEvent(), from("192.0.2.2")))

    expect([refused.status, other.status]).toEqual([429, 204])
    expect(log.warn).toHaveBeenCalledWith({ event: "rate_limit:exceeded", limit: "ip" })
    expect(recordPullRequest).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["not JSON", { body: "{ not json" }],
    ["without its pull request", { body: JSON.stringify({ action: "opened" }) }],
    [
      "with an unreadable address",
      { body: JSON.stringify(pullRequestEvent("opened", { html_url: "javascript:alert(1)" })) },
    ],
  ])("answers 400 to a signed body it cannot read, %s", async (_name, options) => {
    const response = await POST(delivery(null, options))

    expect(response.status).toBe(400)
    expect(recordPullRequest).not.toHaveBeenCalled()
  })

  it.each(["ping", "push"])("answers 204 to the event %s without writing", async (event) => {
    const response = await POST(delivery({ zen: "Design for failure." }, { event }))

    expect(response.status).toBe(204)
    expect(recordPullRequest).not.toHaveBeenCalled()
  })

  it.each(["synchronize", "labeled"])("ignores the action %s", async (action) => {
    const response = await POST(delivery(pullRequestEvent(action)))

    expect(response.status).toBe(204)
    expect(recordPullRequest).not.toHaveBeenCalled()
  })

  it.each([
    ["another owner", { full_name: "globex/agent-veille" }],
    ["a deleted fork", null],
  ])("ignores a pull request that comes from %s", async (_name, repo) => {
    const response = await POST(
      delivery(pullRequestEvent("opened", { head: { ref: "feat/alertes", repo } })),
    )

    expect(response.status).toBe(204)
    expect(recordPullRequest).not.toHaveBeenCalled()
  })

  it("ignores a pull request towards another working branch", async () => {
    const base = { ref: "feat/alertes", repo: { full_name: REPO } }

    const response = await POST(delivery(pullRequestEvent("closed", { merged: true, base })))

    expect(response.status).toBe(204)
    expect(recordPullRequest).not.toHaveBeenCalled()
  })
})
