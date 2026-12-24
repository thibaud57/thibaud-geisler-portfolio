import { beforeEach, describe, expect, it, vi } from "vitest"

import { runAttachmentPath } from "@/lib/agent-jobs/run-attachment-path"
import { getCurrentUser } from "@/lib/get-current-user"
import { eventually, installFakeAgentOs } from "@/testing/agent-os"
import { ATTACHMENT_ID, RUN_ID } from "@/testing/agent-os-fixtures"

import { GET } from "./route"

const config = vi.hoisted(() => ({ AGENT_OS_URL: "", AGENT_OS_SERVICE_TOKEN: "" }))
const { log } = vi.hoisted(() => {
  const spy = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  spy.child.mockReturnValue(spy)
  return { log: spy }
})
vi.mock("@/env", () => ({ env: config }))
vi.mock("@/lib/logger", () => ({ logger: log }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))

const UPSTREAM_PATH = `/runs/${RUN_ID}/attachments/${ATTACHMENT_ID}`

const call = (id = RUN_ID, attachmentId = ATTACHMENT_ID) =>
  GET(new Request(`http://localhost${runAttachmentPath(id, attachmentId)}`), {
    params: Promise.resolve({ id, attachmentId }),
  })

const fake = installFakeAgentOs(config)

beforeEach(() => {
  vi.mocked(getCurrentUser).mockResolvedValue({} as Awaited<ReturnType<typeof getCurrentUser>>)
})

describe("GET /admin/api/runs/[id]/attachments/[attachmentId]", () => {
  it("streams a png with its type and nosniff", async () => {
    fake.reply("GET", UPSTREAM_PATH, {
      contentType: "image/png",
      content: "png-bytes",
      end: "hang",
    })

    const response = await call()
    const reader = response.body?.getReader()
    const chunk = await reader?.read()

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("image/png")
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(response.headers.get("cache-control")).toBe("private, max-age=3600")
    expect(new TextDecoder().decode(chunk?.value)).toBe("png-bytes")
    await reader?.cancel()
  })

  it.each([
    ["image/jpeg", "image/jpeg"],
    ["image/webp", "image/webp"],
    ["image/gif", "image/gif"],
    ["image/png; charset=binary", "image/png"],
  ])("serves an image inline when agent-os says %s", async (upstreamType, servedType) => {
    fake.reply("GET", UPSTREAM_PATH, { contentType: upstreamType, content: "bytes", end: "close" })

    const response = await call()

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe(servedType)
    expect(response.headers.get("content-disposition")).toBeNull()
  })

  it.each([
    ["application/pdf", "application/pdf"],
    ["text/plain; charset=utf-8", "text/plain"],
    ["text/csv", "text/csv"],
    ["text/markdown", "text/markdown"],
  ])(
    "serves another file as a download when agent-os says %s",
    async (upstreamType, servedType) => {
      fake.reply("GET", UPSTREAM_PATH, {
        contentType: upstreamType,
        content: "bytes",
        end: "close",
      })

      const response = await call()
      const body = await response.text()

      expect(response.status).toBe(200)
      expect(response.headers.get("content-type")).toBe(servedType)
      expect(response.headers.get("content-disposition")).toBe("attachment")
      expect(response.headers.get("x-content-type-options")).toBe("nosniff")
      expect(body).toBe("bytes")
    },
  )

  it.each(["image/svg+xml", "text/html"])("refuses %s", async (contentType) => {
    fake.reply("GET", UPSTREAM_PATH, { contentType, content: "<svg/>", end: "hang" })

    const response = await call()
    const body = await response.text()

    expect(response.status).toBe(415)
    expect(body).toBe("")
    await eventually(() => {
      expect(fake.openStreams).toBe(0)
    })
  })

  it("answers 404 for an unknown image", async () => {
    fake.reply("GET", UPSTREAM_PATH, {
      status: 404,
      body: { code: "attachment_not_found", request_id: null },
    })

    const response = await call()

    expect(response.status).toBe(404)
    expect(log.error).not.toHaveBeenCalled()
  })

  it("answers 502 and logs the failure when agent-os is unreachable", async () => {
    fake.reply("GET", UPSTREAM_PATH, { drop: true })

    const response = await call()

    expect(response.status).toBe(502)
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ event: "agent_os:relay_unavailable", code: "unreachable" }),
    )
  })

  it("refuses an unauthenticated read before calling agent-os", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    const response = call()

    await expect(response).rejects.toThrow("unauthorized")
    expect(fake.requests).toHaveLength(0)
  })

  it.each([
    ["run", "not-a-uuid", ATTACHMENT_ID],
    ["attachment", RUN_ID, "not-a-uuid"],
  ])(
    "answers 404 without calling agent-os when the %s id is not a UUID",
    async (_segment, id, attachmentId) => {
      const response = await call(id, attachmentId)

      expect(response.status).toBe(404)
      expect(fake.requests).toHaveLength(0)
    },
  )
})
