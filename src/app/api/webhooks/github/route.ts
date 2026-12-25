import type { NextRequest } from "next/server"

import { env } from "@/env"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { rateLimiter } from "@/lib/rate-limiter"
import { contentLengthSchema } from "@/lib/schemas/content-length"
import { createRequestLogger, extractClientIp } from "@/lib/server-utils"
import { recordPullRequest } from "@/server/dev/pull-requests"
import { forgetRepoFeatures } from "@/server/dev/repo-features"
import { readPullRequestEvent } from "@/server/github/pull-request-event"
import { isSignedByGithub } from "@/server/github/webhook-signature"
import { readCappedBody } from "@/server/http/capped-body"

const IP_RATE_LIMIT = { max: 120, windowMs: 60_000 } as const
const MAX_BODY_BYTES = 1024 * 1024

// Aucun détail dans la réponse : la route est publique, les raisons vont au log.
const reply = (status: 204 | 400 | 401 | 413 | 429, headers?: HeadersInit): Response =>
  new Response(null, { status, headers })

// Hors du matcher de src/proxy.ts (`/api`) : la signature est le seul justificatif de cette route.
export async function POST(request: NextRequest): Promise<Response> {
  const ip = extractClientIp(request.headers.get("x-forwarded-for"))
  const log = createRequestLogger("githubWebhook", ip)
  const reject = (reason: "too_large" | "signature" | "unreadable", status: 400 | 401 | 413) => {
    log.warn({ event: "github_webhook:rejected", reason })
    return reply(status)
  }

  const { allowed, retryAfterSeconds } = rateLimiter.check(`github-webhook:${ip}`, IP_RATE_LIMIT)
  if (!allowed) {
    log.warn({ event: "rate_limit:exceeded", limit: "ip" })
    return reply(429, { "Retry-After": String(retryAfterSeconds) })
  }

  const announced = contentLengthSchema.safeParse(request.headers.get("content-length"))
  if (announced.success && announced.data > MAX_BODY_BYTES) return reject("too_large", 413)
  const maxBytes = announced.success ? announced.data : MAX_BODY_BYTES
  const body = await readCappedBody(request.body, maxBytes)
  if (body.kind === "too_long") return reject("too_large", 413)

  const signature = request.headers.get("x-hub-signature-256")
  if (!isSignedByGithub(body.bytes, signature, env.GITHUB_WEBHOOK_SECRET)) {
    return reject("signature", 401)
  }

  const read = readPullRequestEvent(request.headers.get("x-github-event"), body.bytes)
  if (read.kind === "unreadable") return reject("unreadable", 400)
  if (read.kind === "ignored") {
    log.info({ event: "github_webhook:ignored", reason: read.reason })
    return reply(204)
  }

  const { repo, number, state } = read.fact
  // Un merge peut changer les specs du dépôt sans toucher de carte. Oubliées avant l'écriture : une base qui lève ne
  // laisse pas l'ancienne lecture.
  if (state === "MERGED") forgetRepoFeatures(repo)
  const recording = await recordPullRequest(read.fact)
  if (recording.kind === "ignored") {
    log.info({ event: "github_webhook:ignored", reason: recording.reason, repo, number })
    return reply(204)
  }

  revalidateAdminPages()
  log.info({ event: "github_webhook:received", repo, number, cards: recording.cards })
  return reply(204)
}
