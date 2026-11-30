import { describe, expect, it } from "vitest"

import {
  FOLLOW_UP_CONTROL_MESSAGE,
  FOLLOW_UP_EMPTY_MESSAGE,
  FOLLOW_UP_MAX_LENGTH,
  FOLLOW_UP_TOO_LONG_MESSAGE,
  followUpMessageSchema,
} from "./agent-job"

const firstIssueOf = (message: string) => followUpMessageSchema.safeParse(message).error?.issues[0]

describe("followUpMessageSchema", () => {
  it("trims the edge whitespace and keeps the line feeds", () => {
    const result = followUpMessageSchema.safeParse("  Ligne 1\nLigne 2 \n")

    expect(result.data).toBe("Ligne 1\nLigne 2")
  })

  it("accepts a message of the maximum length", () => {
    const result = followUpMessageSchema.safeParse("a".repeat(FOLLOW_UP_MAX_LENGTH))

    expect(result.success).toBe(true)
  })

  it("counts code points, not UTF-16 units", () => {
    const result = followUpMessageSchema.safeParse("😀".repeat(FOLLOW_UP_MAX_LENGTH))

    expect(result.success).toBe(true)
  })

  it.each([
    ["empty", "", FOLLOW_UP_EMPTY_MESSAGE],
    ["blank after trimming", "   \n ", FOLLOW_UP_EMPTY_MESSAGE],
    ["one character too long", "a".repeat(FOLLOW_UP_MAX_LENGTH + 1), FOLLOW_UP_TOO_LONG_MESSAGE],
    ["carrying a control character", "bon\u0000jour", FOLLOW_UP_CONTROL_MESSAGE],
    ["carrying a tab", "bon\tjour", FOLLOW_UP_CONTROL_MESSAGE],
    ["carrying a carriage return", "bon\r\njour", FOLLOW_UP_CONTROL_MESSAGE],
  ])("tells what to fix in a message %s", (_label, message, expected) => {
    const issue = firstIssueOf(message)

    expect(issue?.message).toBe(expected)
  })
})
