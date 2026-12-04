import { Building2, Globe, Search, Wrench } from "lucide-react"

import { toolIcon } from "./tool-icons"

describe("toolIcon", () => {
  it.each([
    ["mcp__crm__crm_search", Search],
    ["mcp__crm__crm_fetch", Building2],
    ["WebFetch", Globe],
    ["SomeNewTool", Wrench],
  ])("gives %s its glyph", (name, icon) => {
    const result = toolIcon(name)

    expect(result).toBe(icon)
  })
})
