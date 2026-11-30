import { describe, expect, it } from "vitest"

import { quota, rejected, runNotFound } from "@/testing/agent-os-fixtures"

import { isRunConflict, readErrorResponse } from "./errors"

describe("readErrorResponse", () => {
  it("keeps an error code unknown to the contract copy", () => {
    const error = readErrorResponse(409, { code: "future_code", request_id: "req-1" })

    expect(error).toEqual({ code: "rejected", status: 409, reason: "unknown", requestId: "req-1" })
  })

  it("reads a known error code as the reason of the refusal", () => {
    const error = readErrorResponse(404, { code: "run_not_found", request_id: "req-2" })

    expect(error).toEqual({
      code: "rejected",
      status: 404,
      reason: "run_not_found",
      requestId: "req-2",
    })
  })

  it("reads a quota refusal without window nor reset time", () => {
    const error = readErrorResponse(429, {
      code: "quota_guard",
      window: null,
      resets_at: null,
      request_id: null,
    })

    expect(error).toEqual({ code: "quota", window: null, resetsAt: null })
  })

  it("reads the window and the reset time of a quota refusal", () => {
    const error = readErrorResponse(429, {
      code: "quota_guard",
      window: "five_hour",
      resets_at: "2026-11-29T18:00:00Z",
      request_id: "req-3",
    })

    expect(error).toEqual({
      code: "quota",
      window: "five_hour",
      resetsAt: new Date("2026-11-29T18:00:00Z"),
    })
  })

  it("keeps a quota refusal whose reset time is not a date", () => {
    const error = readErrorResponse(429, {
      code: "quota_guard",
      window: "five_hour",
      resets_at: "tomorrow morning",
      request_id: null,
    })

    expect(error).toEqual({ code: "quota", window: "five_hour", resetsAt: null })
  })

  it("reads the detail of an invalid request", () => {
    const error = readErrorResponse(422, {
      detail: [{ type: "missing", loc: ["body", "request"], msg: "Field required" }],
    })

    expect(error).toEqual({
      code: "invalid_request",
      issues: [{ type: "missing", loc: ["body", "request"], msg: "Field required" }],
    })
  })

  it("reads a 422 refusal carrying an error code as a rejection", () => {
    const error = readErrorResponse(422, { code: "unprocessable_content", request_id: null })

    expect(error).toEqual({
      code: "rejected",
      status: 422,
      reason: "unprocessable_content",
      requestId: null,
    })
  })

  it("ignores the fields the contract may add later", () => {
    const error = readErrorResponse(409, { code: "card_busy", request_id: "req-4", extra: 1 })

    expect(error).toEqual({
      code: "rejected",
      status: 409,
      reason: "card_busy",
      requestId: "req-4",
    })
  })

  it("reports an unreadable body with its status", () => {
    const error = readErrorResponse(502, "<html>")

    expect(error).toEqual({ code: "unexpected_response", status: 502 })
  })
})

describe("isRunConflict", () => {
  it.each(["not_waiting", "stale_approval", "state_changed"] as const)(
    "reads a %s refusal as a run that moved on",
    (reason) => {
      const error = rejected(reason, 409).error

      const result = isRunConflict(error)

      expect(result).toBe(true)
    },
  )

  it("does not read a missing run or a quota as a conflict", () => {
    const results = [isRunConflict(runNotFound().error), isRunConflict(quota().error)]

    expect(results).toEqual([false, false])
  })
})
