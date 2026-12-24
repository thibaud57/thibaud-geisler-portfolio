import { describe, expect, it, vi } from "vitest"

import { toRunEvent } from "@/lib/agent-os/run-events"
import { logger } from "@/lib/logger"
import { installFakeAgentOs } from "@/testing/agent-os"
import {
  AT,
  ATTACHMENT_ID,
  doneEvent,
  fiveEvents,
  messageEvent,
  PDF_ATTACHMENT,
  runningEvent,
  toolEvent,
} from "@/testing/agent-os-fixtures"

import { openRunEvents } from "./events"

const config = vi.hoisted(() => ({ AGENT_OS_URL: "", AGENT_OS_SERVICE_TOKEN: "" }))
vi.mock("@/env", () => ({ env: config }))
// Délai d'attente des en-têtes réduit : le vrai (10 s) allongerait la suite sans rien prouver de plus
vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./client")>()),
  AGENT_OS_TIMEOUT_MS: 100,
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

const open = (runId: string, options: { lastEventId?: string; signal?: AbortSignal } = {}) =>
  openRunEvents(runId, { signal: new AbortController().signal, ...options })

const fake = installFakeAgentOs(config)

describe("openRunEvents", () => {
  it("resumes after the given event id", async () => {
    fake.script("run-1", fiveEvents(), "close")

    const opened = await open("run-1", { lastEventId: "3" })
    const ids = opened.ok ? (await Array.fromAsync(opened.value)).map(({ id }) => id) : []

    expect(ids).toEqual(["4", "5"])
    expect(fake.requests.at(-1)?.lastEventId).toBe("3")
  })

  it("reads every event and sends no resumption header without an event id", async () => {
    fake.script("run-1", fiveEvents(), "close")

    const opened = await open("run-1")
    const events = opened.ok ? await Array.fromAsync(opened.value) : []

    expect(events.map(({ id }) => id)).toEqual(["1", "2", "3", "4", "5"])
    expect(events[0]).toEqual({
      id: "1",
      event: { kind: "status", status: "running", failure_reason: null, at: AT },
    })
    expect(fake.requests.at(-1)?.lastEventId).toBeUndefined()
  })

  it("reads an answer and a decision, whichever channel the owner used", async () => {
    fake.script(
      "run-1",
      [
        {
          id: "1",
          kind: "answer",
          data: {
            kind: "answer",
            answers: {
              "Écrire la fiche d'Acme ?": { kind: "choice", labels: ["Accepter"] },
              "Quel secteur ?": { kind: "text", text: "fintech" },
            },
            at: AT,
          },
        },
        {
          id: "2",
          kind: "decision",
          data: { kind: "decision", approval_id: "approval-1", decision: "deny", at: AT },
        },
      ],
      "close",
    )

    const opened = await open("run-1")
    const events = opened.ok ? await Array.fromAsync(opened.value) : []

    expect(events.map(({ event }) => event)).toEqual([
      {
        kind: "answer",
        answers: {
          "Écrire la fiche d'Acme ?": { kind: "choice", labels: ["Accepter"] },
          "Quel secteur ?": { kind: "text", text: "fintech" },
        },
        attachments: [],
        at: AT,
      },
      { kind: "decision", approval_id: "approval-1", decision: "deny", at: AT },
    ])
  })

  it("relays a message event with its attachments", async () => {
    fake.script(
      "run-1",
      [messageEvent("1", "Reprends la fiche d'Acme.", [PDF_ATTACHMENT])],
      "close",
    )

    const opened = await open("run-1")
    const events = opened.ok ? await Array.fromAsync(opened.value) : []

    expect(events.map(({ event }) => toRunEvent(event))).toEqual([
      {
        type: "message",
        text: "Reprends la fiche d'Acme.",
        attachments: [
          {
            id: ATTACHMENT_ID,
            name: "fiche-acme.pdf",
            mediaType: "application/pdf",
            sizeBytes: 19,
          },
        ],
      },
    ])
  })

  it("reads an event written before the release", async () => {
    fake.script(
      "run-1",
      [
        toolEvent("1", "started"),
        {
          id: "2",
          kind: "answer",
          data: {
            kind: "answer",
            answers: { "Quel secteur ?": { kind: "text", text: "fintech" } },
            at: AT,
          },
        },
      ],
      "close",
    )

    const opened = await open("run-1")
    const events = opened.ok ? await Array.fromAsync(opened.value) : []

    expect(events.map(({ event }) => toRunEvent(event))).toMatchObject([
      { type: "tool", target: null, label: null, agentId: null },
      { type: "answer", attachments: [] },
    ])
  })

  it("keeps skipping an unknown kind", async () => {
    fake.script(
      "run-1",
      [{ id: "1", kind: "thinking", data: { kind: "thinking", at: AT } }, doneEvent()],
      "close",
    )

    const opened = await open("run-1")
    const ids = opened.ok ? (await Array.fromAsync(opened.value)).map(({ id }) => id) : []

    expect(ids).toEqual(["5"])
    expect(logger.warn).toHaveBeenCalledWith({
      event: "agent_os:event_skipped",
      reason: "unknown_kind",
      eventId: "1",
      kind: "thinking",
    })
  })

  it("reads the task list, sub-agents and images of a dev run", async () => {
    const dev = [
      {
        kind: "todo",
        tasks: [{ label: "Task 1", status: "pending", started_at: null, finished_at: null }],
        at: AT,
      },
      {
        kind: "agent",
        agent_id: "call-2",
        label: "Revue",
        phase: "started",
        is_error: null,
        at: AT,
      },
      {
        kind: "image",
        attachment_id: ATTACHMENT_ID,
        caption: "Écran de la veille",
        media_type: "image/png",
        at: AT,
      },
    ]
    fake.script(
      "run-1",
      dev.map((data, index) => ({ id: String(index + 1), kind: data.kind, data })),
      "close",
    )

    const opened = await open("run-1")
    const events = opened.ok ? await Array.fromAsync(opened.value) : []

    expect(events.map(({ event }) => event)).toEqual(dev)
  })

  it("skips a keep-alive, an unknown kind and a broken payload without logging their content", async () => {
    fake.script(
      "run-1",
      [
        runningEvent(),
        { comment: "ping" },
        {
          id: "2",
          kind: "thinking",
          data: { kind: "thinking", at: AT, text: "confidential thought" },
        },
        { id: "3", kind: "status", data: '{"confidential": "broken' },
        doneEvent(),
      ],
      "close",
    )

    const opened = await open("run-1")
    const ids = opened.ok ? (await Array.fromAsync(opened.value)).map(({ id }) => id) : []

    expect(ids).toEqual(["1", "5"])
    expect(logger.warn).toHaveBeenCalledWith({
      event: "agent_os:event_skipped",
      reason: "unknown_kind",
      eventId: "2",
      kind: "thinking",
    })
    expect(logger.warn).toHaveBeenCalledWith({
      event: "agent_os:event_skipped",
      reason: "invalid_json",
      eventId: "3",
      kind: undefined,
    })
    expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain("confidential")
  })

  it("skips an event of a known kind that breaks its contract", async () => {
    fake.script(
      "run-1",
      [
        { id: "1", kind: "status", data: { kind: "status", status: "unheard_of", at: AT } },
        doneEvent(),
      ],
      "close",
    )

    const opened = await open("run-1")
    const ids = opened.ok ? (await Array.fromAsync(opened.value)).map(({ id }) => id) : []

    expect(ids).toEqual(["5"])
    expect(logger.warn).toHaveBeenCalledWith({
      event: "agent_os:event_skipped",
      reason: "invalid_event",
      eventId: "1",
      kind: "status",
    })
  })

  it("accepts a failure reason agent-os adds after this client", async () => {
    fake.script(
      "run-1",
      [
        {
          id: "1",
          kind: "status",
          data: { kind: "status", status: "failed", failure_reason: "brand_new_reason", at: AT },
        },
      ],
      "close",
    )

    const opened = await open("run-1")
    const events = opened.ok ? await Array.fromAsync(opened.value) : []

    expect(events).toMatchObject([{ event: { failure_reason: "brand_new_reason" } }])
  })

  it("reads an unknown run as a refusal before any stream", async () => {
    fake.reply("GET", "/runs/run-x/events", {
      status: 404,
      body: { code: "run_not_found", request_id: null },
    })

    const opened = await open("run-x")

    expect(opened).toEqual({
      ok: false,
      error: { code: "rejected", status: 404, reason: "run_not_found", requestId: null },
    })
  })

  it("reads an unreachable service as unreachable", async () => {
    fake.reply("GET", "/runs/run-1/events", { drop: true })

    const opened = await open("run-1")

    expect(opened).toEqual({ ok: false, error: { code: "unreachable" } })
  })

  it("ends the iteration without error and closes the connection when the signal aborts", async () => {
    fake.script("run-1", [runningEvent()], "hang")
    const controller = new AbortController()

    const opened = await open("run-1", { signal: controller.signal })
    const ids: string[] = []
    if (opened.ok) {
      for await (const { id } of opened.value) {
        ids.push(id)
        controller.abort()
      }
    }

    expect(ids).toEqual(["1"])
    await expect.poll(() => fake.openStreams, { interval: 5 }).toBe(0)
  })

  it("reads a service that never sends its headers as unreachable although the caller signal has no deadline", async () => {
    fake.reply("GET", "/runs/run-1/events", { hang: true })

    const opened = await open("run-1")

    expect(opened).toEqual({ ok: false, error: { code: "unreachable" } })
  })
})
