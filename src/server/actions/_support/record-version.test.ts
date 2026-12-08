import { describe, expect, it, vi } from "vitest"

import { fail, ok } from "@/server/result"

import { withFormVersion } from "./record-version"

const VERSION = "2026-01-01T00:00:00.000Z"

function formDataWith(version?: string): FormData {
  const formData = new FormData()
  if (version !== undefined) formData.set("version", version)
  return formData
}

describe("withFormVersion", () => {
  it("hands the submitted version to the domain with the parsed data", async () => {
    const persist = vi.fn(() => Promise.resolve(ok("saved")))

    const result = await withFormVersion(formDataWith(VERSION), persist)({ name: "Acme" })

    expect(result).toEqual({ ok: true, value: "saved" })
    expect(persist).toHaveBeenCalledWith({ name: "Acme" }, VERSION)
  })

  it("passes the domain failure through", async () => {
    const persist = () => Promise.resolve(fail({ code: "not_found" as const }))

    const result = await withFormVersion(formDataWith(VERSION), persist)({})

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it.each([
    ["absent", undefined],
    ["malformed", "yesterday"],
  ])("answers stale without calling the domain when the version is %s", async (_label, version) => {
    const persist = vi.fn(() => Promise.resolve(ok("saved")))

    const result = await withFormVersion(formDataWith(version), persist)({})

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(persist).not.toHaveBeenCalled()
  })
})
