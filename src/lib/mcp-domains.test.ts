import { isAppToolVerb, parseAppTool } from "./mcp-domains"

describe("parseAppTool", () => {
  it.each([
    ["mcp__missions__missions_create", { domain: "missions", verb: "create" }],
    ["mcp__dev__dev_fetch", { domain: "dev", verb: "fetch" }],
    ["mcp__finances__finances_query", { domain: "finances", verb: "query" }],
    ["mcp__crm__crm_fetch_company_logo", { domain: "crm", verb: "fetch_company_logo" }],
  ])("parses the domain and verb of an app tool (%s)", (name, parsed) => {
    const result = parseAppTool(name)

    expect(result).toEqual(parsed)
  })

  it.each([
    "mcp__crm__missions_create",
    "mcp__foo__foo_create",
    "mcp__crm2__crm2_create",
    "mcp__claude_ai_Gmail__create_draft",
    "WebFetch",
  ])("rejects a tool outside the app (%s)", (name) => {
    const result = parseAppTool(name)

    expect(result).toBeNull()
  })
})

describe("isAppToolVerb", () => {
  it.each(["search", "fetch", "query", "create", "update", "delete", "upload"])(
    "accepts %s",
    (verb) => {
      const result = isAppToolVerb(verb)

      expect(result).toBe(true)
    },
  )

  it.each(["fetch_company_logo", "Search", ""])("refuses %j", (verb) => {
    const result = isAppToolVerb(verb)

    expect(result).toBe(false)
  })
})
