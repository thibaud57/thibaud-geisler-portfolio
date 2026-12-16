import { describe, expect, it } from "vitest"

import { companyToolsInputSchema } from "./company-tool"

describe("companyToolsInputSchema", () => {
  it("rejects duplicate tool names ignoring case", () => {
    const result = companyToolsInputSchema.safeParse({
      tools: [{ name: "Jira" }, { id: "tool-2", name: " jira " }],
    })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["tools", 1, "name"]])
  })
})
