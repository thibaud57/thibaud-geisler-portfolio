import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
const { log } = vi.hoisted(() => ({ log: { error: vi.fn(), warn: vi.fn() } }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))
vi.mock("@/server/agent-os/client", () => ({ transcribeAudio: vi.fn() }))

import { getCurrentUser } from "@/lib/get-current-user"
import { transcribeAudio } from "@/server/agent-os/client"
import { ok } from "@/server/result"
import { rejected, unreachable } from "@/testing/agent-os-fixtures"

import { POST } from "./route"

const AUDIO = "webm-opus-dictee"

const request = (headers: Record<string, string>, signal?: AbortSignal) =>
  new Request("http://localhost/admin/api/transcriptions", {
    method: "POST",
    signal,
    body: AUDIO,
    headers: { "Content-Type": "audio/webm", ...headers },
  })

const recording = (signal?: AbortSignal) =>
  request({ "Content-Length": String(AUDIO.length) }, signal)

describe("POST /admin/api/transcriptions", () => {
  it("refuses a request without an admin session before relaying anything", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    const response = POST(recording())

    await expect(response).rejects.toThrow("unauthorized")
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it("relays the recording to agent-os and returns its text", async () => {
    vi.mocked(transcribeAudio).mockResolvedValueOnce(ok({ text: "Relancer Acme lundi" }))

    const response = await POST(recording())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, text: "Relancer Acme lundi" })
    const [body, size] = vi.mocked(transcribeAudio).mock.calls[0] ?? []
    expect(size).toBe(AUDIO.length)
    expect(await new Response(body).text()).toBe(AUDIO)
  })

  it("marks the fallback unavailable when agent-os has no transcription configured", async () => {
    vi.mocked(transcribeAudio).mockResolvedValueOnce(rejected("transcription_unavailable", 503))

    const response = await POST(recording())

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ ok: false, failure: "unavailable" })
    expect(log.error).not.toHaveBeenCalled()
  })

  it.each([
    ["transcription_failed", 502],
    ["transcription_format_refused", 415],
    ["transcription_too_large", 413],
  ] as const)("logs a %s refusal and reports a failed transcription", async (reason, status) => {
    vi.mocked(transcribeAudio).mockResolvedValueOnce(rejected(reason, status))

    const response = await POST(recording())

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ ok: false, failure: "failed" })
    expect(log.error).toHaveBeenCalledWith({
      event: "agent_os:transcription_failed",
      code: "rejected",
      status,
      reason,
    })
  })

  it("reports an unreachable agent-os as a failed transcription", async () => {
    vi.mocked(transcribeAudio).mockResolvedValueOnce(unreachable())

    const response = await POST(recording())

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ ok: false, failure: "failed" })
  })

  it("refuses a declared size above 2 MiB without calling agent-os", async () => {
    const response = await POST(request({ "Content-Length": String(2 * 1024 * 1024 + 1) }))

    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ ok: false, failure: "failed" })
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it.each([
    ["no declared size", request({})],
    ["an unreadable declared size", request({ "Content-Length": "1 Mo" })],
    ["an empty declared size", request({ "Content-Length": "0" })],
  ])("refuses a request with %s without calling agent-os", async (_label, sent) => {
    const response = await POST(sent)

    expect(response.status).toBe(400)
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it("logs no error when the dictation is cancelled during the transcription", async () => {
    const controller = new AbortController()
    vi.mocked(transcribeAudio).mockImplementationOnce(() => {
      controller.abort()
      return Promise.resolve(unreachable())
    })

    const response = await POST(recording(controller.signal))

    expect(response.status).toBe(499)
    expect(log.error).not.toHaveBeenCalled()
  })
})
