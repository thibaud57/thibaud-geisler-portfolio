import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
const { log } = vi.hoisted(() => ({ log: { error: vi.fn() } }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))
vi.mock("@/server/agent-os/client", () => ({ uploadAttachment: vi.fn() }))

import { MAX_FILE_BYTES, MAX_FILE_MEBIBYTES } from "@/lib/file-limits"
import { getCurrentUser } from "@/lib/get-current-user"
import { uploadAttachment } from "@/server/agent-os/client"
import { ok } from "@/server/result"
import {
  ATTACHMENT_CONTENT as CONTENT,
  ATTACHMENT_ID,
  rejected,
  unreachable,
} from "@/testing/agent-os-fixtures"

import { POST } from "./route"

const DISPOSITION = "attachment; filename*=UTF-8''fiche%20acme%20%C3%A9t%C3%A9.pdf"

const request = (headers: Record<string, string>, signal?: AbortSignal) =>
  new Request("http://localhost/admin/api/attachments", {
    method: "POST",
    signal,
    body: CONTENT,
    headers,
  })

const upload = (headers: Record<string, string> = {}, signal?: AbortSignal) =>
  request(
    { "Content-Disposition": DISPOSITION, "Content-Length": String(CONTENT.length), ...headers },
    signal,
  )

describe("POST /admin/api/attachments", () => {
  it("refuses a request without an admin session before relaying anything", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    const response = POST(upload())

    await expect(response).rejects.toThrow("unauthorized")
    expect(uploadAttachment).not.toHaveBeenCalled()
  })

  it("relays the raw body and the decoded file name to agent-os", async () => {
    vi.mocked(uploadAttachment).mockResolvedValueOnce(
      ok({ id: ATTACHMENT_ID, kind: "pdf", size_bytes: CONTENT.length }),
    )

    const response = await POST(upload())

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ ok: true, id: ATTACHMENT_ID })
    const [body, file] = vi.mocked(uploadAttachment).mock.calls[0] ?? []
    expect(file).toEqual({ name: "fiche acme été.pdf", size: CONTENT.length })
    expect(await new Response(body).text()).toBe(CONTENT)
  })

  it.each([
    {
      failure: "an attachment_too_large refusal",
      answer: rejected("attachment_too_large", 413),
      status: 413,
      message: `Fichier de plus de ${MAX_FILE_MEBIBYTES} Mo`,
    },
    {
      failure: "an attachment_type_refused refusal",
      answer: rejected("attachment_type_refused", 415),
      status: 415,
      message: "Format non pris en charge",
    },
    {
      failure: "an unreachable agent-os as a bad gateway",
      answer: unreachable(),
      status: 502,
      message: "agent-os ne répond pas, réessayez plus tard",
    },
  ])("renders $failure with its reason", async ({ answer, status, message }) => {
    vi.mocked(uploadAttachment).mockResolvedValueOnce(answer)

    const response = await POST(upload())

    expect(response.status).toBe(status)
    expect(await response.json()).toEqual({ ok: false, reason: message })
  })

  it("refuses a declared size above the cap with its reason, without calling agent-os", async () => {
    const response = await POST(upload({ "Content-Length": String(MAX_FILE_BYTES + 1) }))

    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({
      ok: false,
      reason: `Fichier de plus de ${MAX_FILE_MEBIBYTES} Mo`,
    })
    expect(uploadAttachment).not.toHaveBeenCalled()
  })

  it.each([
    ["no declared size", request({ "Content-Disposition": DISPOSITION })],
    ["an unreadable declared size", upload({ "Content-Length": "12 Mo" })],
  ])("refuses a request with %s, without calling agent-os", async (_label, sent) => {
    const response = await POST(sent)

    expect(response.status).toBe(411)
    expect(await response.json()).toEqual({
      ok: false,
      reason: "Taille du fichier absente ou illisible",
    })
    expect(uploadAttachment).not.toHaveBeenCalled()
  })

  it("logs no error when the browser abandons the upload", async () => {
    const controller = new AbortController()
    vi.mocked(uploadAttachment).mockImplementationOnce(() => {
      controller.abort()
      return Promise.resolve(rejected("http_error", 400))
    })

    const response = await POST(upload({}, controller.signal))

    expect(response.status).toBe(499)
    expect(log.error).not.toHaveBeenCalled()
  })

  it("logs an agent-os failure by its code and status", async () => {
    vi.mocked(uploadAttachment).mockResolvedValueOnce(rejected("unauthorized", 401))

    const response = await POST(upload())

    expect(response.status).toBe(502)
    expect(log.error).toHaveBeenCalledWith({
      event: "agent_os:attachment_upload_failed",
      code: "rejected",
      status: 401,
    })
  })

  it("refuses a request without a file name, without calling agent-os", async () => {
    const response = await POST(upload({ "Content-Disposition": "attachment" }))

    expect(response.status).toBe(400)
    expect(uploadAttachment).not.toHaveBeenCalled()
  })
})
