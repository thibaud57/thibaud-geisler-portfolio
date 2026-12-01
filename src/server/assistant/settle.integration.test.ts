import { beforeEach, describe, expect, it, vi } from "vitest"

import { installFakeAgentOs } from "@/testing/agent-os"
import {
  QUOTA_RESETS_AT,
  RUN_ID,
  runOut,
  statusEvent,
  textEvent,
} from "@/testing/agent-os-fixtures"
import { seedConversation, turnOf } from "@/testing/assistant"
import { resetDatabase } from "@/testing/prisma"

import { settleRunTurn } from "./settle"

// `DATABASE_URL` reste lue par le client Prisma de `@/lib/prisma` : l'env remplacé la porte aussi
const config = vi.hoisted(() => ({
  AGENT_OS_URL: "",
  AGENT_OS_SERVICE_TOKEN: "",
  DATABASE_URL: process.env["DATABASE_URL"],
}))
vi.mock("@/env", () => ({ env: config }))
// Délai réduit : le vrai (10 s) allongerait la suite pour prouver le même abandon
vi.mock("@/server/agent-os/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/agent-os/client")>()),
  AGENT_OS_TIMEOUT_MS: 300,
}))
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }))

const fake = installFakeAgentOs(config)

beforeEach(resetDatabase)

const replyRun = (overrides: Parameters<typeof runOut>[0]) => {
  fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: runOut({ id: RUN_ID, ...overrides }) })
}

describe("settleRunTurn", () => {
  it("records the reply assembled from the events of a finished run", async () => {
    await seedConversation({ turns: [{ runId: RUN_ID }] })
    replyRun({ status: "done" })
    fake.script(
      RUN_ID,
      [textEvent("1", "Lead "), textEvent("2", "créé."), statusEvent("3", "done")],
      "close",
    )

    const result = await settleRunTurn(RUN_ID)

    expect(result).toEqual({ ok: true, value: "settled" })
    expect(await turnOf(RUN_ID)).toMatchObject({ reply: "Lead créé.", outcome: "DONE" })
  })

  it("writes nothing while the run is still active", async () => {
    await seedConversation({ turns: [{ runId: RUN_ID }] })
    replyRun({ status: "running" })

    const result = await settleRunTurn(RUN_ID)

    expect(result).toEqual({ ok: true, value: "active" })
    expect(await turnOf(RUN_ID)).toMatchObject({ reply: null, outcome: null })
  })

  it("expires the turn without a reply when agent-os no longer knows the run", async () => {
    await seedConversation({ turns: [{ runId: RUN_ID }] })
    fake.reply("GET", `/runs/${RUN_ID}`, {
      status: 404,
      body: { code: "run_not_found", request_id: null },
    })

    const result = await settleRunTurn(RUN_ID)

    expect(result).toEqual({ ok: true, value: "settled" })
    expect(await turnOf(RUN_ID)).toMatchObject({ reply: null, outcome: "EXPIRED" })
  })

  it("records the failure reason and the quota reset of a failed run", async () => {
    await seedConversation({ turns: [{ runId: RUN_ID }] })
    replyRun({
      status: "failed",
      failure_reason: "quota_exhausted",
      quota_resets_at: QUOTA_RESETS_AT.toISOString(),
    })
    fake.script(RUN_ID, [textEvent("1", "Je commence."), statusEvent("2", "failed")], "close")

    await settleRunTurn(RUN_ID)

    expect(await turnOf(RUN_ID)).toMatchObject({
      outcome: "FAILED",
      failureReason: "quota_exhausted",
      quotaResetsAt: QUOTA_RESETS_AT,
    })
  })

  it("leaves a turn that is already settled untouched", async () => {
    await seedConversation({ turns: [{ runId: RUN_ID, reply: "Déjà là", outcome: "DONE" }] })
    replyRun({ status: "done" })
    fake.script(RUN_ID, [textEvent("1", "Autre texte"), statusEvent("2", "done")], "close")

    const result = await settleRunTurn(RUN_ID)

    expect(result).toEqual({ ok: true, value: "unchanged" })
    expect(await turnOf(RUN_ID)).toMatchObject({ reply: "Déjà là", outcome: "DONE" })
  })

  it("settles nothing when the stream closes without a final status", async () => {
    await seedConversation({ turns: [{ runId: RUN_ID }] })
    replyRun({ status: "done" })
    fake.script(RUN_ID, [textEvent("1", "Début de la répon")], "close")

    const result = await settleRunTurn(RUN_ID)

    expect(result).toEqual({ ok: false, error: { code: "unreachable" } })
    expect(await turnOf(RUN_ID)).toMatchObject({ reply: null, outcome: null })
  })

  it("settles nothing when the replay stops before the stream ends, so a later read retries", async () => {
    await seedConversation({ turns: [{ runId: RUN_ID }] })
    replyRun({ status: "done" })
    fake.script(RUN_ID, [textEvent("1", "Début de la répon")], "hang")

    const result = await settleRunTurn(RUN_ID)

    expect(result).toEqual({ ok: false, error: { code: "unreachable" } })
    expect(await turnOf(RUN_ID)).toMatchObject({ reply: null, outcome: null })
  })
})
