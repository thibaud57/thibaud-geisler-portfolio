import { Briefcase, Building2, FolderKanban, Globe, Search, Wrench } from "lucide-react"

import { BillingIcon } from "@/lib/icons"

import { toolIcon } from "./tool-icons"

describe("toolIcon", () => {
  it.each([
    ["mcp__crm__crm_search", Search],
    ["mcp__crm__crm_fetch", Building2],
    ["mcp__crm__crm_query", Search],
    ["mcp__crm__crm_update", Building2],
    ["mcp__crm__crm_fetch_company_logo", Building2],
    ["mcp__portfolio__portfolio_create", FolderKanban],
    ["mcp__portfolio__portfolio_query", Search],
    ["mcp__missions__missions_fetch", Briefcase],
    ["mcp__missions__missions_search", Search],
    ["mcp__missions__missions_delete", Briefcase],
    ["mcp__comptabilite__comptabilite_fetch", BillingIcon],
    ["mcp__foo__foo_create", Wrench],
    ["WebFetch", Globe],
    ["SomeNewTool", Wrench],
  ])("gives %s its glyph", (name, icon) => {
    const result = toolIcon(name)

    expect(result).toBe(icon)
  })
})
