import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { toRunEvent } from "@/lib/agent-os/run-events"
import { getCurrentUser } from "@/lib/get-current-user"
import { eventually, FAKE_TOKEN, startFakeAgentOs, installFakeAgentOs } from "@/testing/agent-os"
import {
  AT,
  fiveEvents,
  RUN_ID,
  runningEvent,
  runOut,
  textEvent,
  toolEvent,
} from "@/testing/agent-os-fixtures"

import { GET } from "./route"

const config = vi.hoisted(() => ({ AGENT_OS_URL: "", AGENT_OS_SERVICE_TOKEN: "" }))
const { log } = vi.hoisted(() => {
  const spy = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  // `logger.child({ route })` rend le même espion : les appels de la route et d'`agent-os` s'y retrouvent
  spy.child.mockReturnValue(spy)
  return { log: spy }
})
vi.mock("@/env", () => ({ env: config }))
vi.mock("@/lib/logger", () => ({ logger: log }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
// Enveloppé pour faire échouer la traduction dans un test : un bug du relais doit remonter, pas être pris pour une coupure
vi.mock("@/lib/agent-os/run-events", async (orig) => {
  const actual = await orig<typeof import("@/lib/agent-os/run-events")>()
  return { ...actual, toRunEvent: vi.fn(actual.toRunEvent) }
})
vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  connection: vi.fn(),
}))

const eventsUrl = (id: string) => `http://localhost/admin/api/runs/${id}/events`
const contextFor = (id: string) => ({ params: Promise.resolve({ id }) })
const call = (request = new Request(eventsUrl(RUN_ID)), id = RUN_ID) => GET(request, contextFor(id))
const relayText = async (request?: Request) => (await call(request)).text()

const decoder = new TextDecoder()

const readerOf = (response: Response) => {
  if (response.body === null) throw new Error("the response has no body")
  return response.body.getReader()
}

const fake = installFakeAgentOs(config)

beforeEach(() => {
  vi.mocked(getCurrentUser).mockResolvedValue({} as Awaited<ReturnType<typeof getCurrentUser>>)
})

afterEach(() => {
  vi.useRealTimers()
})

describe("GET /admin/api/runs/[id]/events", () => {
  it("never calls agent-os when the guard refuses the session", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    const response = call()

    await expect(response).rejects.toThrow("unauthorized")
    expect(fake.requests).toHaveLength(0)
  })

  it("ends with an end event once the run is finished", async () => {
    fake.script(RUN_ID, fiveEvents(), "close")
    fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: runOut({ status: "done" }) })

    const response = await call()
    const text = await response.text()

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8")
    expect(response.headers.get("cache-control")).toBe("no-cache, no-transform")
    expect(response.headers.get("x-accel-buffering")).toBe("no")
    expect(text).toContain("event: tool\n")
    expect(text).toContain("id: 5\n")
    expect(text.trimEnd().endsWith('event: end\ndata: {"type":"end"}')).toBe(true)
  })

  it("writes events in the portfolio format with their upstream id", async () => {
    fake.script(RUN_ID, [toolEvent("4", "finished")], "close")
    fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: runOut({ status: "done" }) })

    const text = await relayText()

    const data = JSON.stringify({
      type: "tool",
      callId: "call-1",
      name: "crm_fetch",
      phase: "finished",
      isError: false,
      target: null,
      label: null,
      agentId: null,
      at: AT,
    })
    expect(text).toContain(`event: tool\ndata: ${data}\nid: 4\n\n`)
  })

  it.each([
    ["the run is still active", { status: 200, body: runOut({ status: "waiting" }) }],
    [
      "the run cannot be read back",
      { status: 404, body: { code: "run_not_found", request_id: null } },
    ],
  ])("writes no end event when %s", async (_case, reply) => {
    fake.script(RUN_ID, [runningEvent()], "close")
    fake.reply("GET", `/runs/${RUN_ID}`, reply)

    const text = await relayText()

    expect(text).toContain("event: status\n")
    expect(text).not.toContain("event: end")
  })

  it("ends with an end event when the run failed for a reason added after this client", async () => {
    const failed = { ...runOut({ status: "failed" }), failure_reason: "reason_added_later" }
    fake.script(RUN_ID, [runningEvent()], "close")
    fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: failed })

    const text = await relayText()

    expect(text.trimEnd().endsWith('event: end\ndata: {"type":"end"}')).toBe(true)
  })

  it("does not relay a finding", async () => {
    fake.script(
      RUN_ID,
      [
        {
          id: "1",
          kind: "finding",
          data: {
            kind: "finding",
            id: "7d3f1c52-8a4e-4b6d-9c21-5e0a3b8f4d96",
            severity: "high",
            category: "security",
            title: "Confidential finding title",
            path: null,
            line: null,
            page: null,
            at: AT,
          },
        },
        textEvent("2", "Done."),
      ],
      "close",
    )
    fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: runOut({ status: "done" }) })

    const text = await relayText()

    expect(text).toContain("event: text\n")
    expect(text).not.toContain("Confidential finding title")
    expect(text).not.toContain("id: 1\n")
  })

  it("forwards a numeric Last-Event-ID to agent-os", async () => {
    fake.script(RUN_ID, fiveEvents(), "close")
    fake.reply("GET", `/runs/${RUN_ID}`, { status: 200, body: runOut({ status: "done" }) })

    const text = await relayText(
      new Request(eventsUrl(RUN_ID), { headers: { "Last-Event-ID": "3" } }),
    )

    expect(fake.requests[0]?.lastEventId).toBe("3")
    expect(text).not.toContain("id: 3\n")
    expect(text).toContain("id: 4\n")
  })

  it.each(["abc", "1.5", "12345678901234567890", ""])(
    "does not forward the Last-Event-ID %j",
    async (lastEventId) => {
      fake.script(RUN_ID, [runningEvent()], "close")

      await relayText(new Request(eventsUrl(RUN_ID), { headers: { "Last-Event-ID": lastEventId } }))

      expect(fake.requests[0]?.lastEventId).toBeUndefined()
    },
  )

  it("answers 404 when agent-os does not know the run", async () => {
    const response = await call()

    expect(response.status).toBe(404)
    expect(log.error).not.toHaveBeenCalled()
  })

  it("answers 404 without calling agent-os when the id is not a UUID", async () => {
    const response = await call(new Request(eventsUrl("not-a-uuid")), "not-a-uuid")

    expect(response.status).toBe(404)
    expect(fake.requests).toHaveLength(0)
  })

  it("answers 502 and logs the failure without the token when agent-os is unreachable", async () => {
    fake.reply("GET", `/runs/${RUN_ID}/events`, { drop: true })

    const response = await call()

    expect(response.status).toBe(502)
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ event: "agent_os:relay_unavailable", code: "unreachable" }),
    )
    expect(JSON.stringify(log.error.mock.calls)).not.toContain(FAKE_TOKEN)
  })

  it("answers 502 when agent-os rejects the service token", async () => {
    fake.reply("GET", `/runs/${RUN_ID}/events`, {
      status: 401,
      body: { code: "unauthorized", request_id: null },
    })

    const response = await call()

    expect(response.status).toBe(502)
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "agent_os:relay_unavailable",
        code: "rejected",
        status: 401,
      }),
    )
  })

  it("does not log an unavailability when the browser aborts while the stream opens", async () => {
    const controller = new AbortController()
    controller.abort()

    await call(new Request(eventsUrl(RUN_ID), { signal: controller.signal }))

    expect(log.error).not.toHaveBeenCalled()
  })

  it("closes the agent-os connection when the browser aborts", async () => {
    fake.script(RUN_ID, [runningEvent()], "hang")
    const controller = new AbortController()

    const response = await call(new Request(eventsUrl(RUN_ID), { signal: controller.signal }))
    const reader = readerOf(response)
    await reader.read()
    await eventually(() => {
      expect(fake.openStreams).toBe(1)
    })
    controller.abort()

    await eventually(() => {
      expect(fake.openStreams).toBe(0)
    })
    await expect(reader.read()).resolves.toMatchObject({ done: true })
  })

  it("logs nothing when the browser leaves with an abort reason that is not an AbortError", async () => {
    fake.script(RUN_ID, [runningEvent()], "hang")
    const controller = new AbortController()

    const response = await call(new Request(eventsUrl(RUN_ID), { signal: controller.signal }))
    const reader = readerOf(response)
    await reader.read()
    await eventually(() => {
      expect(fake.openStreams).toBe(1)
    })

    // Next pose sa propre raison sur le signal de la requête quand le navigateur ferme le flux
    controller.abort(new Error("the browser closed the stream"))

    await eventually(() => {
      expect(fake.openStreams).toBe(0)
    })
    await expect(reader.read()).resolves.toMatchObject({ done: true })
    expect(log.error).not.toHaveBeenCalled()
    expect(log.warn).not.toHaveBeenCalled()
  })

  it("closes the agent-os connection when the browser cancels the response body", async () => {
    fake.script(RUN_ID, [runningEvent()], "hang")

    const response = await call()
    const reader = readerOf(response)
    await reader.read()
    await eventually(() => {
      expect(fake.openStreams).toBe(1)
    })
    await reader.cancel()

    await eventually(() => {
      expect(fake.openStreams).toBe(0)
    })
  })

  it("fails the stream and logs an error when translating an event throws", async () => {
    fake.script(RUN_ID, [runningEvent()], "close")
    vi.mocked(toRunEvent).mockImplementationOnce(() => {
      throw new TypeError("translation bug")
    })

    const response = await call()

    await expect(response.text()).rejects.toThrow("translation bug")
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ event: "agent_os:relay_failed" }),
    )
    expect(log.warn).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: "agent_os:relay_interrupted" }),
    )
    await eventually(() => {
      expect(fake.openStreams).toBe(0)
    })
  })

  it("closes without an end event and logs a warning when the upstream stream is cut", async () => {
    const cut = await startFakeAgentOs()
    cut.script(RUN_ID, [runningEvent()], "hang")
    config.AGENT_OS_URL = cut.url

    const response = await call()
    const reader = readerOf(response)
    await reader.read()
    await cut.close()
    const rest = await reader.read()

    expect(rest.done).toBe(true)
    await eventually(() => {
      expect(log.warn).toHaveBeenCalledWith(
        expect.objectContaining({ event: "agent_os:relay_interrupted" }),
      )
    })
  })

  it("writes a keep-alive comment every 15 seconds while the stream is open", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    fake.script(RUN_ID, [], "hang")
    const controller = new AbortController()

    const response = await call(new Request(eventsUrl(RUN_ID), { signal: controller.signal }))
    const reader = readerOf(response)
    vi.advanceTimersByTime(15_000)
    const chunk = await reader.read()
    controller.abort()

    expect(decoder.decode(chunk.value)).toBe(": ping\n\n")
  })
})
