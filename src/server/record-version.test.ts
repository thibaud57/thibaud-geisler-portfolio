import { describe, expect, it } from "vitest"

import { checkRecordVersion } from "./record-version"

const VERSION = "2026-01-01T00:00:00.000Z"

describe("checkRecordVersion", () => {
  it("accepts the version the form was opened on", () => {
    const result = checkRecordVersion(VERSION, VERSION)

    expect(result).toEqual({ ok: true, value: true })
  })

  it("refuses a version another write has moved past", () => {
    const result = checkRecordVersion("2026-01-02T00:00:00.000Z", VERSION)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
  })

  it("reports a record that no longer exists", () => {
    const result = checkRecordVersion(null, VERSION)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
