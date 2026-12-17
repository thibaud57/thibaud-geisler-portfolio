import { describe, expect, it } from "vitest"

import { companyToolsInputSchema } from "./company-tool"

describe("companyToolsInputSchema", () => {
  it("rejects duplicate tool names ignoring case", () => {
    const result = companyToolsInputSchema.safeParse({
      tools: [
        { name: "Jira", kind: "TEMPS" },
        { id: "tool-2", name: " jira ", kind: "TEMPS" },
      ],
    })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["tools", 1, "name"]])
  })

  it("accepts a tool with a known kind", () => {
    const result = companyToolsInputSchema.safeParse({
      tools: [{ name: "Timesheet", kind: "TEMPS" }],
    })

    expect(result.success).toBe(true)
  })

  it("rejects a tool without a kind", () => {
    const result = companyToolsInputSchema.safeParse({ tools: [{ name: "Timesheet" }] })

    expect(result.success).toBe(false)
  })

  it("rejects an unknown tool kind", () => {
    const result = companyToolsInputSchema.safeParse({
      tools: [{ name: "Timesheet", kind: "PLANNING" }],
    })

    expect(result.success).toBe(false)
  })
})
