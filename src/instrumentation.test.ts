import * as Sentry from "@sentry/nextjs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { errorLog } = vi.hoisted(() => ({ errorLog: vi.fn() }))

vi.mock("@sentry/nextjs", () => ({
  captureRequestError: vi.fn(),
  pinoIntegration: { untrackLogger: vi.fn() },
}))
vi.mock("../sentry.server.config", () => ({}))
vi.mock("./lib/logger", () => ({ logger: { child: () => ({ error: errorLog }) } }))

import { onRequestError, register } from "./instrumentation"

const TOKEN = "fictional-upload-ticket"

const requestOn = (path: string) => ({ path, method: "PUT", headers: {} })
const context = {
  routerKind: "App Router",
  routePath: "/api/mcp/uploads/[ticket]",
  routeType: "route",
  renderSource: undefined,
  revalidateReason: undefined,
} as const

beforeEach(async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs")
  await register()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("onRequestError", () => {
  it("writes neither the log line nor the Sentry capture with the upload ticket", async () => {
    await onRequestError(
      new Error("bucket unreachable"),
      requestOn(`/api/mcp/uploads/${TOKEN}`),
      context,
    )

    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(TOKEN)
    expect(JSON.stringify(vi.mocked(Sentry.captureRequestError).mock.calls)).not.toContain(TOKEN)
    expect(errorLog).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "request:unhandled_error",
        path: "/api/mcp/uploads/[ticket]",
      }),
    )
  })

  it("keeps the path of any other route", async () => {
    await onRequestError(new Error("boom"), requestOn("/fr/projets"), context)

    expect(errorLog).toHaveBeenCalledWith(expect.objectContaining({ path: "/fr/projets" }))
  })
})
