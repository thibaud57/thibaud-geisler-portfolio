import { afterEach, describe, expect, it, vi } from "vitest"

import { devCardIdSchema } from "@/lib/ids"
import { closedPortUrl, FAKE_TOKEN, installFakeAgentOs } from "@/testing/agent-os"
import {
  ATTACHMENT_CONTENT as CONTENT,
  ATTACHMENT_ID,
  AUDIO_CONTENT as AUDIO,
  repoSpecOut,
  RUN_ID,
  runOut,
} from "@/testing/agent-os-fixtures"

import {
  abandonRun,
  agentOsFetch,
  answerRun,
  createRun,
  decideRun,
  getHealth,
  getRun,
  listFeatures,
  listFindings,
  listRepos,
  listRepoSpecs,
  listRuns,
  openRunAttachment,
  retryRun,
  sendConversationMessage,
  sendRunMessage,
  startConversation,
  stopRun,
  transcribeAudio,
  uploadAttachment,
} from "./client"

const config = vi.hoisted(() => ({ AGENT_OS_URL: "", AGENT_OS_SERVICE_TOKEN: "" }))
vi.mock("@/env", () => ({ env: config }))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

const CONVERSATION_ID = "5c1d9a40-7e2b-4a8f-b3d6-2f9e8c4a1d77"

const CARD_ID = devCardIdSchema.parse("card-22")

const fake = installFakeAgentOs(config)

const bodyOf = (text: string) => new Blob([text]).stream()

describe("createRun", () => {
  it("tells a replayed idempotency key from a new run", async () => {
    fake.reply("POST", "/runs", { status: 200, body: runOut({ status: "queued" }) })

    const result = await createRun({ type: "enrich_company", company_id: "c-1" }, "key-1")

    expect(result).toMatchObject({ ok: true, value: { run: { status: "queued" }, created: false } })
    expect(fake.requests.at(-1)).toMatchObject({
      authorization: `Bearer ${FAKE_TOKEN}`,
      body: { request: { type: "enrich_company", company_id: "c-1" }, idempotency_key: "key-1" },
    })
  })

  it("reports a created run on a 201", async () => {
    fake.reply("POST", "/runs", { status: 201, body: runOut({ status: "queued" }) })

    const result = await createRun({ type: "enrich_company", company_id: "c-1" }, "key-2")

    expect(result).toMatchObject({ ok: true, value: { created: true } })
  })

  it("joins the card to the run it creates", async () => {
    fake.reply("POST", "/runs", { status: 201, body: runOut({ status: "queued" }) })

    await createRun({ type: "enrich_company", company_id: "c-1" }, "key-4", CARD_ID)

    expect(fake.requests.at(-1)?.body).toEqual({
      request: { type: "enrich_company", company_id: "c-1" },
      idempotency_key: "key-4",
      card_id: CARD_ID,
    })
  })

  it("reads a validation refusal as an invalid request", async () => {
    fake.reply("POST", "/runs", {
      status: 422,
      body: { detail: [{ loc: ["body", "request"], msg: "Field required", type: "missing" }] },
    })

    const result = await createRun({ type: "enrich_company", company_id: "c-1" }, "key-3")

    expect(result).toEqual({
      ok: false,
      error: {
        code: "invalid_request",
        issues: [{ loc: ["body", "request"], msg: "Field required", type: "missing" }],
      },
    })
  })
})

describe("getRun", () => {
  it("returns the run read from the service", async () => {
    fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: runOut() })

    const result = await getRun(RUN_ID)

    expect(result).toEqual({ ok: true, value: runOut() })
  })

  it("reports a rejected token as unauthorized", async () => {
    config.AGENT_OS_SERVICE_TOKEN = "wrong-token-0123456789abcdef012345"

    const result = await getRun(RUN_ID)

    expect(result).toEqual({
      ok: false,
      error: { code: "rejected", status: 401, reason: "unauthorized", requestId: null },
    })
  })

  it.each([
    ["reads a known refusal code as its reason", 404, "run_not_found", "run_not_found", "req-1"],
    [
      "keeps a refusal code absent from the contract as unknown",
      409,
      "future_code",
      "unknown",
      "req-2",
    ],
  ])("%s", async (_label, status, code, reason, requestId) => {
    fake.reply("GET", `/runs/${RUN_ID}`, { status, body: { code, request_id: requestId } })

    const result = await getRun(RUN_ID)

    expect(result).toEqual({
      ok: false,
      error: { code: "rejected", status, reason, requestId },
    })
  })

  it("reads a quota refusal with its reset time", async () => {
    fake.reply("GET", `/runs/${RUN_ID}`, {
      status: 429,
      body: { code: "quota_guard", window: "5h", resets_at: "2026-11-29T18:00:00Z" },
    })

    const result = await getRun(RUN_ID)

    expect(result).toEqual({
      ok: false,
      error: { code: "quota", window: "5h", resetsAt: new Date("2026-11-29T18:00:00Z") },
    })
  })

  it("reports unreachable once the service stops answering after a refusal", async () => {
    fake.reply("GET", `/runs/${RUN_ID}`, {
      status: 404,
      body: { code: "run_not_found", request_id: null },
    })
    fake.reply("GET", `/runs/${RUN_ID}`, { drop: true })

    const refused = await getRun(RUN_ID)
    const dropped = await getRun(RUN_ID)

    expect(refused).toMatchObject({ ok: false, error: { code: "rejected", status: 404 } })
    expect(dropped).toEqual({ ok: false, error: { code: "unreachable" } })
  })

  it("reports unreachable when nothing listens on the configured port", async () => {
    config.AGENT_OS_URL = await closedPortUrl()

    const result = await getRun(RUN_ID)

    expect(result).toEqual({ ok: false, error: { code: "unreachable" } })
  })

  it("reads a failed run whose failure reason the contract does not list yet", async () => {
    const failed = { ...runOut({ status: "failed" }), failure_reason: "reason_added_later" }
    fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: failed })

    const result = await getRun(RUN_ID)

    expect(result).toEqual({ ok: true, value: failed })
  })

  it.each([
    ["a 200 outside the contract", 200, { id: "not-a-uuid" }],
    ["a refusal without a JSON body", 502, undefined],
  ])("reports %s as an unexpected response", async (_label, status, body) => {
    fake.reply("GET", `/runs/${RUN_ID}`, { status, body })

    const result = await getRun(RUN_ID)

    expect(result).toEqual({ ok: false, error: { code: "unexpected_response", status } })
  })
})

describe("request timeout", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("reports unreachable when the service does not answer within the delay", async () => {
    fake.reply("GET", `/runs/${RUN_ID}`, { hang: true })
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(AbortSignal.timeout(50))

    const result = await getRun(RUN_ID)

    expect(result).toEqual({ ok: false, error: { code: "unreachable" } })
    expect(timeout).toHaveBeenCalledWith(10_000)
  })

  it("returns null when the caller aborts its own signal", async () => {
    fake.reply("GET", "/runs", { hang: true })

    const response = await agentOsFetch("/runs", { signal: AbortSignal.timeout(50) })

    expect(response).toBeNull()
  })
})

describe("caller's signal", () => {
  it.each([
    { path: `/runs/${RUN_ID}`, read: (signal: AbortSignal) => getRun(RUN_ID, signal) },
    { path: "/runs", read: (signal: AbortSignal) => listRuns({}, signal) },
    {
      path: `/runs/${RUN_ID}/findings`,
      read: (signal: AbortSignal) => listFindings(RUN_ID, signal),
    },
  ])("aborts a run read on the caller's signal ($path)", async ({ path, read }) => {
    fake.reply("GET", path, { hang: true })

    const result = await read(AbortSignal.timeout(50))

    expect(result).toEqual({ ok: false, error: { code: "unreachable" } })
  })
})

describe("abandonRun", () => {
  it("posts the abandon without a body", async () => {
    fake.reply("POST", `/runs/${RUN_ID}/abandon`, { status: 200, body: runOut() })

    const result = await abandonRun(RUN_ID)

    expect(result.ok).toBe(true)
    expect(fake.requests.at(-1)).toMatchObject({ method: "POST", body: undefined })
  })
})

describe("failures that are not the network", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("lets an error other than a network failure propagate", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new RangeError("programmer error"))

    const result = getRun(RUN_ID)

    await expect(result).rejects.toThrow("programmer error")
  })

  it("lets a TypeError that is not an undici network failure propagate", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("bad"))

    const result = getRun(RUN_ID)

    await expect(result).rejects.toThrow("bad")
  })
})

describe("listRuns", () => {
  it("sends the page cursor as a query string", async () => {
    fake.reply("GET", "/runs", { status: 200, body: { items: [runOut()], next_before: RUN_ID } })

    const result = await listRuns({ limit: 5, before: CONVERSATION_ID })

    expect(result).toEqual({ ok: true, value: { items: [runOut()], next_before: RUN_ID } })
    expect(fake.requests.at(-1)?.path).toBe(`/runs?limit=5&before=${CONVERSATION_ID}`)
  })

  it("sends no query string without a page cursor", async () => {
    fake.reply("GET", "/runs", { status: 200, body: { items: [], next_before: null } })

    await listRuns({})

    expect(fake.requests.at(-1)?.path).toBe("/runs")
  })
})

describe("listFindings", () => {
  it("returns the findings of an audit run", async () => {
    const findings = [
      {
        id: "0193a8f0-0000-7000-8000-0000000000f1",
        severity: "high",
        category: "quality",
        title: "Flux lu sans délai d'expiration",
        path: "src/feed.ts",
        line: 42,
        detail: "Un flux qui ne répond pas bloque la collecte.",
        page: null,
        created_at: "2026-11-29T10:00:00Z",
      },
    ]
    fake.reply("GET", `/runs/${RUN_ID}/findings`, { status: 200, body: findings })

    const result = await listFindings(RUN_ID)

    expect(result).toEqual({ ok: true, value: findings })
  })
})

describe("stopRun", () => {
  it("tells an interrupted run from one already finished", async () => {
    fake.reply("POST", `/runs/${RUN_ID}/stop`, {
      status: 200,
      body: { outcome: "interrupted", status: null },
    })
    fake.reply("POST", `/runs/${RUN_ID}/stop`, {
      status: 200,
      body: { outcome: "already_finished", status: "done" },
    })

    const first = await stopRun(RUN_ID)
    const second = await stopRun(RUN_ID)

    expect(first).toEqual({ ok: true, value: { outcome: "interrupted", status: null } })
    expect(second).toEqual({ ok: true, value: { outcome: "already_finished", status: "done" } })
  })
})

describe("answerRun", () => {
  it("sends the answers keyed by their question", async () => {
    fake.reply("POST", `/runs/${RUN_ID}/answer`, { status: 200, body: runOut() })

    const result = await answerRun(RUN_ID, {
      "Quelle société ?": { kind: "choice", labels: ["Acme"] },
    })

    expect(result).toEqual({ ok: true, value: runOut() })
    expect(fake.requests.at(-1)?.body).toEqual({
      answers: { "Quelle société ?": { kind: "choice", labels: ["Acme"] } },
      attachments: [],
    })
  })

  it("sends the attachments in the body", async () => {
    fake.reply("POST", `/runs/${RUN_ID}/answer`, { status: 200, body: runOut() })

    await answerRun(RUN_ID, { "Quelle société ?": { kind: "text", text: "Acme" } }, [ATTACHMENT_ID])

    expect(fake.requests.at(-1)?.body).toEqual({
      answers: { "Quelle société ?": { kind: "text", text: "Acme" } },
      attachments: [ATTACHMENT_ID],
    })
  })
})

describe("decideRun", () => {
  it("sends the decision bound to its approval", async () => {
    fake.reply("POST", `/runs/${RUN_ID}/decision`, { status: 200, body: runOut() })

    const result = await decideRun(RUN_ID, "0123456789abcdef", "deny")

    expect(result).toEqual({ ok: true, value: runOut() })
    expect(fake.requests.at(-1)?.body).toEqual({
      approval_id: "0123456789abcdef",
      decision: "deny",
    })
  })
})

describe("retryRun", () => {
  it("posts the retry without a body", async () => {
    fake.reply("POST", `/runs/${RUN_ID}/retry`, { status: 200, body: runOut() })

    const result = await retryRun(RUN_ID)

    expect(result).toEqual({ ok: true, value: runOut() })
    expect(fake.requests.at(-1)).toMatchObject({ method: "POST", body: undefined })
  })
})

describe("sendRunMessage", () => {
  it.each([200, 201])("accepts a %i as the run answering the message", async (status) => {
    fake.reply("POST", `/runs/${RUN_ID}/messages`, { status, body: runOut() })

    const result = await sendRunMessage(RUN_ID, "Merci", "key-4")

    expect(result).toEqual({ ok: true, value: runOut() })
    expect(fake.requests.at(-1)?.body).toEqual({
      message: "Merci",
      idempotency_key: "key-4",
      attachments: [],
    })
  })

  it("sends the attachments in the body", async () => {
    fake.reply("POST", `/runs/${RUN_ID}/messages`, { status: 201, body: runOut() })

    await sendRunMessage(RUN_ID, "Merci", "key-4", [ATTACHMENT_ID])

    expect(fake.requests.at(-1)?.body).toEqual({
      message: "Merci",
      idempotency_key: "key-4",
      attachments: [ATTACHMENT_ID],
    })
  })
})

describe("conversations", () => {
  const reply = { conversation_id: CONVERSATION_ID, run: runOut(), new_session: true }

  it("opens a conversation and returns the id the service assigned", async () => {
    fake.reply("POST", "/conversations", { status: 201, body: reply })

    const result = await startConversation({ message: "Bonjour", idempotency_key: "key-5" })

    expect(result).toEqual({ ok: true, value: reply })
    expect(fake.requests.at(-1)?.body).toEqual({ message: "Bonjour", idempotency_key: "key-5" })
  })

  it("sends a message on the conversation id", async () => {
    fake.reply("POST", `/conversations/${CONVERSATION_ID}/messages`, {
      status: 201,
      body: { ...reply, new_session: false },
    })

    const result = await sendConversationMessage(CONVERSATION_ID, {
      message: "Et ensuite ?",
      idempotency_key: "key-6",
    })

    expect(result).toEqual({ ok: true, value: { ...reply, new_session: false } })
    expect(fake.requests.at(-1)).toMatchObject({
      path: `/conversations/${CONVERSATION_ID}/messages`,
      body: { message: "Et ensuite ?", idempotency_key: "key-6" },
    })
  })
})

describe("uploadAttachment", () => {
  it("sends the raw body with the file name encoded in Content-Disposition", async () => {
    fake.reply("POST", "/attachments", {
      status: 201,
      body: { id: ATTACHMENT_ID, kind: "pdf", size_bytes: CONTENT.length },
    })

    const result = await uploadAttachment(bodyOf(CONTENT), {
      name: "fiche acme (été).pdf",
      size: CONTENT.length,
    })

    expect(result).toEqual({
      ok: true,
      value: { id: ATTACHMENT_ID, kind: "pdf", size_bytes: CONTENT.length },
    })
    expect(fake.requests.at(-1)).toMatchObject({
      authorization: `Bearer ${FAKE_TOKEN}`,
      body: CONTENT,
      headers: {
        "content-type": "application/octet-stream",
        "content-disposition":
          "attachment; filename*=UTF-8''fiche%20acme%20%28%C3%A9t%C3%A9%29.pdf",
        "content-length": String(CONTENT.length),
      },
    })
  })

  it("reads a too large refusal as its reason", async () => {
    fake.reply("POST", "/attachments", {
      status: 413,
      body: { code: "attachment_too_large", request_id: null },
    })

    const result = await uploadAttachment(bodyOf(CONTENT), {
      name: "fiche-acme.pdf",
      size: CONTENT.length,
    })

    expect(result).toEqual({
      ok: false,
      error: { code: "rejected", status: 413, reason: "attachment_too_large", requestId: null },
    })
  })
})

describe("openRunAttachment", () => {
  const path = `/runs/${RUN_ID}/attachments/${ATTACHMENT_ID}`

  it("returns the response of the attachment with its bytes unread", async () => {
    fake.reply("GET", path, { contentType: "image/png", content: "png-bytes", end: "close" })

    const result = await openRunAttachment(RUN_ID, ATTACHMENT_ID, new AbortController().signal)
    const text = result.ok ? await result.value.text() : null

    expect(text).toBe("png-bytes")
    expect(fake.requests.at(-1)).toMatchObject({ path, authorization: `Bearer ${FAKE_TOKEN}` })
  })

  it("gives up without throwing when the browser leaves before the headers", async () => {
    const browser = new AbortController()
    browser.abort(new Error("ResponseAborted"))

    const result = await openRunAttachment(RUN_ID, ATTACHMENT_ID, browser.signal)

    expect(result).toEqual({ ok: false, error: { code: "unreachable" } })
  })

  it("reads an unknown attachment as its reason", async () => {
    fake.reply("GET", path, {
      status: 404,
      body: { code: "attachment_not_found", request_id: null },
    })

    const result = await openRunAttachment(RUN_ID, ATTACHMENT_ID, new AbortController().signal)

    expect(result).toEqual({
      ok: false,
      error: { code: "rejected", status: 404, reason: "attachment_not_found", requestId: null },
    })
  })
})

describe("transcribeAudio", () => {
  it("sends the raw recording as WebM and returns the text", async () => {
    fake.reply("POST", "/transcriptions", { status: 200, body: { text: "Relancer Acme lundi" } })

    const result = await transcribeAudio(bodyOf(AUDIO), AUDIO.length)

    expect(result).toEqual({ ok: true, value: { text: "Relancer Acme lundi" } })
    expect(fake.requests.at(-1)).toMatchObject({
      authorization: `Bearer ${FAKE_TOKEN}`,
      body: AUDIO,
      headers: { "content-type": "audio/webm", "content-length": String(AUDIO.length) },
    })
  })

  it("reads an unconfigured transcription as its reason", async () => {
    fake.reply("POST", "/transcriptions", {
      status: 503,
      body: { code: "transcription_unavailable", request_id: "req-1" },
    })

    const result = await transcribeAudio(bodyOf(AUDIO), AUDIO.length)

    expect(result).toEqual({
      ok: false,
      error: {
        code: "rejected",
        status: 503,
        reason: "transcription_unavailable",
        requestId: "req-1",
      },
    })
  })
})

describe("getHealth", () => {
  it("reports the service up", async () => {
    fake.reply("GET", "/health", { status: 200, body: { status: "ok" } })

    const result = await getHealth()

    expect(result).toEqual({ ok: true, value: { up: true, stopped: [] } })
  })

  it("reports a service down on a 503 instead of an error", async () => {
    fake.reply("GET", "/health", { status: 503, body: { status: "down", stopped: ["telegram"] } })

    const result = await getHealth()

    expect(result).toEqual({ ok: true, value: { up: false, stopped: ["telegram"] } })
  })
})

describe("listFeatures", () => {
  const path = "/repos/acme/agent-veille/features"

  it("returns the features of the repository", async () => {
    const features = [{ section: "post_mvp", number: 1, title: "Alertes", slug: "alertes" }]
    fake.reply("GET", path, { status: 200, body: features })

    const result = await listFeatures("acme/agent-veille")

    expect(result).toEqual({ ok: true, value: features })
  })

  it("reads a repository without brainstorm as its reason", async () => {
    fake.reply("GET", path, {
      status: 404,
      body: { code: "brainstorm_not_found", request_id: null },
    })

    const result = await listFeatures("acme/agent-veille")

    expect(result).toEqual({
      ok: false,
      error: { code: "rejected", status: 404, reason: "brainstorm_not_found", requestId: null },
    })
  })
})

describe("listRepoSpecs", () => {
  const path = "/repos/acme/agent-veille/specs"

  it("returns the specs of the repository, readable or not", async () => {
    const specs = [
      repoSpecOut("alertes/01-schema", { status: "implemented" }),
      repoSpecOut("alertes/02-envoi", { title: null, status: null }),
    ]
    fake.reply("GET", path, { status: 200, body: specs })

    const result = await listRepoSpecs("acme/agent-veille")

    expect(result).toEqual({ ok: true, value: specs })
  })

  it("reads a repository agent-os does not pilot as its reason", async () => {
    fake.reply("GET", path, { status: 409, body: { code: "repo_not_piloted", request_id: null } })

    const result = await listRepoSpecs("acme/agent-veille")

    expect(result).toEqual({
      ok: false,
      error: { code: "rejected", status: 409, reason: "repo_not_piloted", requestId: null },
    })
  })
})

describe("listRepos", () => {
  it("returns the repositories of the GitHub App", async () => {
    const repos = [{ full_name: "acme/agent-veille", archived: true }]
    fake.reply("GET", "/repos", { status: 200, body: repos })

    const result = await listRepos()

    expect(result).toEqual({ ok: true, value: repos })
  })
})
