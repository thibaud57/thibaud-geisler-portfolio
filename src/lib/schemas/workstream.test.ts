import { describe, expect, it } from "vitest"

import { workstreamInputSchema } from "./workstream"
import { deliverableInputSchema, noteInputSchema, taskInputSchema } from "./workstream-items"

const validWorkstream = {
  title: "Refonte de la recherche",
  priority: "HAUTE",
  types: ["ANALYSE"],
  estimatedDays: "",
  details: "",
}

describe("workstreamInputSchema", () => {
  it("rejects a workstream without type", () => {
    const result = workstreamInputSchema.safeParse({ ...validWorkstream, types: [] })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["types"]])
  })

  it("rejects an estimate that is not a multiple of half a day", () => {
    const rejected = workstreamInputSchema.safeParse({ ...validWorkstream, estimatedDays: "2.3" })
    const accepted = workstreamInputSchema.safeParse({ ...validWorkstream, estimatedDays: "2.5" })

    expect(rejected.success).toBe(false)
    expect(accepted.data?.estimatedDays).toBe(2.5)
  })

  it.each(["0x10", "1e2", "-0", "9e307", ".5", "2,5"])(
    "rejects the estimate %j that is not a plain decimal",
    (estimatedDays) => {
      const result = workstreamInputSchema.safeParse({ ...validWorkstream, estimatedDays })

      expect(result.success).toBe(false)
    },
  )

  it.each([
    ["0", 0],
    ["0.5", 0.5],
    ["12", 12],
  ] as const)("accepts the plain decimal estimate %j", (estimatedDays, expected) => {
    const result = workstreamInputSchema.safeParse({ ...validWorkstream, estimatedDays })

    expect(result.data?.estimatedDays).toBe(expected)
  })

  it("turns empty clearable fields into null and an absent date into undefined", () => {
    const result = workstreamInputSchema.parse({ ...validWorkstream, takenOn: "" })

    expect(result).toMatchObject({ estimatedDays: null, details: null, takenOn: undefined })
  })
})

describe("taskInputSchema", () => {
  it("rejects a ticket url that is not http or https", () => {
    const result = taskInputSchema.safeParse({
      label: "Indexer",
      group: "",
      ticketRef: "",
      ticketUrl: "ftp://example.com",
    })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["ticketUrl"]])
  })
})

describe("deliverableInputSchema", () => {
  it("parses a location by kind", () => {
    const result = deliverableInputSchema.parse({
      label: "Plan",
      group: "",
      location: { kind: "url", url: "https://example.com/plan" },
    })

    expect(result.location).toEqual({ kind: "url", url: "https://example.com/plan" })
  })

  it("keeps no place when the location kind is none", () => {
    const result = deliverableInputSchema.safeParse({
      label: "Plan",
      group: "",
      location: { kind: "none", url: "https://example.com/plan" },
    })

    expect(result.data?.location).toEqual({ kind: "none" })
  })
})

describe("noteInputSchema", () => {
  it("accepts a date only when it is a real calendar day", () => {
    const rejected = noteInputSchema.safeParse({ date: "2027-02-31", text: "Point client" })
    const accepted = noteInputSchema.safeParse({ date: "2027-02-28", text: "Point client" })

    expect(rejected.success).toBe(false)
    expect(accepted.data?.date).toEqual(new Date("2027-02-28T00:00:00.000Z"))
  })
})
