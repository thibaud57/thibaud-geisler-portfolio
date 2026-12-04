import { describe, expect, it } from "vitest"

import { quota, rejected, runNotFound } from "@/testing/agent-os-fixtures"

import { isRunConflict, readErrorResponse } from "./errors"

describe("readErrorResponse", () => {
  it.each([
    [
      "keeps an error code unknown to the contract copy",
      409,
      { code: "future_code", request_id: "req-1" },
      { code: "rejected", status: 409, reason: "unknown", requestId: "req-1" },
    ],
    [
      "reads a known error code as the reason of the refusal",
      404,
      { code: "run_not_found", request_id: "req-2" },
      { code: "rejected", status: 404, reason: "run_not_found", requestId: "req-2" },
    ],
    [
      "reads a 422 refusal carrying an error code as a rejection",
      422,
      { code: "unprocessable_content", request_id: null },
      { code: "rejected", status: 422, reason: "unprocessable_content", requestId: null },
    ],
    [
      "ignores the fields the contract may add later",
      409,
      { code: "card_busy", request_id: "req-4", extra: 1 },
      { code: "rejected", status: 409, reason: "card_busy", requestId: "req-4" },
    ],
  ])("%s", (_label, status, body, expected) => {
    const error = readErrorResponse(status, body)

    expect(error).toEqual(expected)
  })

  it.each([
    [
      "reads a quota refusal without window nor reset time",
      { code: "quota_guard", window: null, resets_at: null, request_id: null },
      { code: "quota", window: null, resetsAt: null },
    ],
    [
      "reads the window and the reset time of a quota refusal",
      {
        code: "quota_guard",
        window: "five_hour",
        resets_at: "2026-11-29T18:00:00Z",
        request_id: "req-3",
      },
      { code: "quota", window: "five_hour", resetsAt: new Date("2026-11-29T18:00:00Z") },
    ],
    [
      "keeps a quota refusal whose reset time is not a date",
      { code: "quota_guard", window: "five_hour", resets_at: "tomorrow morning", request_id: null },
      { code: "quota", window: "five_hour", resetsAt: null },
    ],
  ])("%s", (_label, body, expected) => {
    const error = readErrorResponse(429, body)

    expect(error).toEqual(expected)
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
