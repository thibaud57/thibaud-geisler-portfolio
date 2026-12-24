import type { Step, ToolStep } from "@/lib/agent-jobs/thread"
import { agentStep, toolStep } from "@/testing/thread-steps"

import { summaryOf } from "./step-summary"

const calls = (count: number, toolName: string, overrides: Partial<ToolStep> = {}): Step[] =>
  Array.from({ length: count }, () => toolStep({ toolName, ...overrides }))

describe("summaryOf", () => {
  it.each<[string, Step[]]>([
    ["12 fiches lues", calls(12, "mcp__crm__crm_fetch")],
    [
      "1 fiche lue, 1 fiche écrite",
      [...calls(1, "mcp__crm__crm_fetch"), ...calls(1, "mcp__crm__crm_create")],
    ],
    [
      "3 fiches écrites",
      [
        ...calls(1, "mcp__crm__crm_create"),
        ...calls(1, "mcp__missions__missions_update"),
        ...calls(1, "mcp__portfolio__portfolio_upload"),
      ],
    ],
    [
      "1 fiche écrite, 1 fiche supprimée",
      [...calls(1, "mcp__crm__crm_delete"), ...calls(1, "mcp__crm__crm_update")],
    ],
    ["2 fiches supprimées", calls(2, "mcp__crm__crm_delete")],
    [
      "8 fichiers lus, 3 fichiers modifiés, 4 commandes",
      [
        ...calls(4, "Bash"),
        ...calls(1, "Edit"),
        ...calls(1, "Write"),
        ...calls(1, "NotebookEdit"),
        ...calls(8, "Read"),
      ],
    ],
    [
      "1 fichier lu, 1 fichier modifié, 1 commande",
      [...calls(1, "Read"), ...calls(1, "Edit"), ...calls(1, "Bash")],
    ],
    ["2 recherches dans les fichiers", [...calls(1, "Grep"), ...calls(1, "Glob")]],
    [
      "1 recherche dans les fichiers, 1 recherche web",
      [...calls(1, "WebSearch"), ...calls(1, "Grep")],
    ],
    ["2 recherches web", [...calls(1, "WebSearch"), ...calls(1, "mcp__jina__search_web")]],
    ["3 pages lues", [...calls(2, "WebFetch"), ...calls(1, "mcp__jina__read_url")]],
    ["1 page lue, 1 étape", [...calls(1, "Skill"), ...calls(1, "WebFetch")]],
    [
      "14 actions dans le navigateur",
      calls(14, "mcp__plugin_playwright_playwright__browser_click"),
    ],
    [
      "1 action dans le navigateur, 1 agent",
      [agentStep(), ...calls(1, "mcp__plugin_playwright_playwright__browser_navigate")],
    ],
    ["2 agents", [agentStep(), agentStep({ id: "agent-2" })]],
    [
      "3 étapes",
      [
        ...calls(1, "mcp__crm__crm_search"),
        ...calls(1, "mcp__crm__crm_query"),
        ...calls(1, "mcp__crm__crm_fetch_company_logo"),
      ],
    ],
    [
      "2 fiches lues, 1 arrêtée",
      [
        ...calls(1, "mcp__crm__crm_delete", { state: "stopped" }),
        ...calls(2, "mcp__crm__crm_fetch"),
      ],
    ],
    [
      "2 fiches lues, 2 arrêtées",
      [
        ...calls(2, "mcp__crm__crm_update", { state: "stopped" }),
        ...calls(2, "mcp__crm__crm_fetch"),
      ],
    ],
    [
      "3 fiches écrites, 1 en échec, 1 arrêtée",
      [
        ...calls(1, "mcp__crm__crm_delete", { state: "stopped" }),
        ...calls(1, "mcp__crm__crm_update", { state: "error" }),
        ...calls(3, "mcp__crm__crm_update"),
      ],
    ],
    ["2 étapes arrêtées", calls(2, "mcp__crm__crm_delete", { state: "stopped" })],
    [
      "1 étape en échec, 1 arrêtée",
      [
        ...calls(1, "mcp__crm__crm_create", { state: "stopped" }),
        ...calls(1, "Bash", { state: "error" }),
      ],
    ],
    [
      "3 fiches écrites, 1 en échec",
      [
        ...calls(1, "mcp__crm__crm_update", { state: "error" }),
        ...calls(3, "mcp__crm__crm_update"),
      ],
    ],
    ["1 commande, 1 en échec", [agentStep({ state: "error" }), ...calls(1, "Bash")]],
    ["2 étapes en échec", calls(2, "Bash", { state: "error" })],
  ])("summarizes a group as %s", (summary, steps) => {
    const result = summaryOf(steps)

    expect(result).toBe(summary)
  })

  it("gives no summary to a lone step", () => {
    const result = summaryOf(calls(1, "Bash"))

    expect(result).toBeNull()
  })
})
