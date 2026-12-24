import {
  Briefcase,
  Building2,
  CircleAlert,
  CircleX,
  FilePen,
  FileText,
  FileX,
  FolderKanban,
  Globe,
  Mail,
  MousePointerClick,
  Search,
  Sparkles,
  Terminal,
  User,
  UserPlus,
  Wrench,
} from "lucide-react"

import { BillingIcon } from "@/lib/icons"
import { recordStep } from "@/testing/thread-steps"

import { toolIcon, toolStepIcon } from "./tool-icons"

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
    ["Read", FileText],
    ["Edit", FilePen],
    ["Write", FilePen],
    ["NotebookEdit", FilePen],
    ["Grep", Search],
    ["Glob", Search],
    ["Bash", Terminal],
    ["Skill", Sparkles],
    ["mcp__claude_ai_Gmail__search_threads", Mail],
    ["mcp__gmail__create_draft", Mail],
    ["mcp__plugin_playwright_playwright__browser_click", MousePointerClick],
  ])("gives %s its glyph", (name, icon) => {
    const result = toolIcon(name)

    expect(result).toBe(icon)
  })
})

describe("toolStepIcon", () => {
  it.each([
    ["a company", recordStep("company"), Building2],
    ["a lead", recordStep("lead", { toolName: "mcp__crm__crm_update" }), UserPlus],
    ["a contact", recordStep("contact", { toolName: "mcp__crm__crm_create" }), User],
    [
      "an open point",
      recordStep("workstream-open-point", { toolName: "mcp__missions__missions_update" }),
      CircleAlert,
    ],
    [
      "a type without a glyph of its own",
      recordStep("workstream-task", { toolName: "mcp__missions__missions_fetch" }),
      Briefcase,
    ],
    [
      "an unknown type",
      recordStep("spreadsheet", { toolName: "mcp__portfolio__portfolio_fetch" }),
      FolderKanban,
    ],
    ["a list", recordStep("lead", { toolName: "mcp__crm__crm_query" }), Search],
    ["a successful deletion", recordStep("contact", { toolName: "mcp__crm__crm_delete" }), FileX],
    [
      "a failed deletion",
      recordStep("contact", { toolName: "mcp__crm__crm_delete", state: "error" }),
      CircleX,
    ],
  ])("gives a record the icon of its type: %s", (_label, step, icon) => {
    const result = toolStepIcon(step)

    expect(result).toBe(icon)
  })
})
