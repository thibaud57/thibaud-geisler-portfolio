import { describe, expect, it } from "vitest"

import {
  addLeadSchema,
  answerSchema,
  CANDIDATE_IDS_MAX,
  candidateIdsSchema,
  FOLLOW_UP_CONTROL_MESSAGE,
  FOLLOW_UP_EMPTY_MESSAGE,
  FOLLOW_UP_MAX_LENGTH,
  FOLLOW_UP_TOO_LONG_MESSAGE,
  followUpMessageSchema,
  followUpSchema,
} from "./agent-job"

const firstIssueOf = (message: string) => followUpMessageSchema.safeParse(message).error?.issues[0]

describe("followUpMessageSchema", () => {
  it("trims the edge whitespace and keeps the line feeds", () => {
    const result = followUpMessageSchema.safeParse("  Ligne 1\nLigne 2 \n")

    expect(result.data).toBe("Ligne 1\nLigne 2")
  })

  it.each([
    ["accepts a message of the maximum length", "a".repeat(FOLLOW_UP_MAX_LENGTH)],
    ["counts code points, not UTF-16 units", "😀".repeat(FOLLOW_UP_MAX_LENGTH)],
  ])("%s", (_label, message) => {
    const result = followUpMessageSchema.safeParse(message)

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

const uuidOf = (index: number): string =>
  `0b8e2f6e-5d1c-4f43-9a3e-${index.toString(16).padStart(12, "0")}`

describe("candidateIdsSchema", () => {
  it("drops a repeated identifier and keeps the order received", () => {
    const [a, b] = [uuidOf(1), uuidOf(2)]

    const result = candidateIdsSchema.parse([b, a, b])

    expect(result).toEqual([b, a])
  })

  it("accepts a selection of one page of the view", () => {
    const ids = Array.from({ length: CANDIDATE_IDS_MAX }, (_, index) => uuidOf(index))

    const result = candidateIdsSchema.safeParse(ids)

    expect(result.success).toBe(true)
  })

  it("refuses a selection longer than a page of the view", () => {
    const ids = Array.from({ length: CANDIDATE_IDS_MAX + 1 }, (_, index) => uuidOf(index))

    const result = candidateIdsSchema.safeParse(ids)

    expect(result.success).toBe(false)
  })
})

describe("addLeadSchema", () => {
  it.each([
    ["turns a blank name into no name and trims the company", { name: "  ", company: " Acme " }],
    ["turns an absent name into no name", { company: "Acme" }],
    ["reads its own output again, where the name is null", { name: null, company: "Acme" }],
  ])("%s", (_label, input) => {
    const result = addLeadSchema.parse(input)

    expect(result).toEqual({ name: null, company: "Acme" })
  })

  it.each([['Acme "SAS"'], ["Acme\nSAS"], ["A".repeat(201)], [""]])(
    "refuses %j as a company",
    (company) => {
      const result = addLeadSchema.safeParse({ name: "Jane Doe", company })

      expect(result.success).toBe(false)
    },
  )

  it("accepts a name of 200 characters", () => {
    const result = addLeadSchema.safeParse({ name: "A".repeat(200), company: "Acme" })

    expect(result.success).toBe(true)
  })

  it("refuses a name with a double quote", () => {
    const result = addLeadSchema.safeParse({ name: 'Jane "Doe"', company: "Acme" })

    expect(result.success).toBe(false)
  })
})

const attachmentIds = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => uuidOf(index + 1))

const textAnswer = () => ({ Q: { kind: "text", text: "Garde Acme" } })

const attachedPayloads = [
  ["an answer", answerSchema, { runId: uuidOf(0), answers: textAnswer() }],
  ["a follow-up", followUpSchema, { runId: uuidOf(0), idempotencyKey: "key-1" }],
] as const

describe.each(attachedPayloads)("the attachments of %s", (_label, schema, payload) => {
  it.each([
    ["no attachment at all", undefined, []],
    ["five distinct attachments", attachmentIds(5), attachmentIds(5)],
  ])("accepts %s", (_case, attachments, expected) => {
    const result = schema.safeParse({ ...payload, attachments })

    expect(result.data?.attachments).toEqual(expected)
  })

  it.each([
    ["too many attachments", attachmentIds(6)],
    ["a duplicate attachment", [uuidOf(1), uuidOf(1)]],
  ])("refuses %s", (_case, attachments) => {
    const result = schema.safeParse({ ...payload, attachments })

    expect(result.success).toBe(false)
  })
})

describe("answerSchema", () => {
  it("refuses attachments beside choice answers only", () => {
    const answers = { Q: { kind: "choice", labels: ["Accepter"] } }

    const result = answerSchema.safeParse({
      runId: uuidOf(0),
      answers,
      attachments: attachmentIds(1),
    })

    expect(result.success).toBe(false)
  })

  it("accepts attachments when one of the answers is typed", () => {
    const answers = { ...textAnswer(), R: { kind: "choice", labels: ["Accepter"] } }

    const result = answerSchema.safeParse({
      runId: uuidOf(0),
      answers,
      attachments: attachmentIds(1),
    })

    expect(result.success).toBe(true)
  })
})
