import type { ToolStep } from "@/lib/agent-jobs/thread"
import type { StepTarget } from "@/lib/agent-os/run-events"
import { entityTarget, toolStep } from "@/testing/thread-steps"

import { isHiddenTool, stepTitle, toolLabel } from "./tool-labels"

const file = (path: string): StepTarget => ({ kind: "path", path })

describe("toolLabel", () => {
  it.each([
    ["mcp__crm__crm_search", "Recherche dans le CRM"],
    ["mcp__crm__crm_fetch", "Lecture d'une fiche"],
    ["mcp__crm__crm_create", "Écriture dans le CRM"],
    ["mcp__crm__crm_update", "Écriture dans le CRM"],
    ["mcp__crm__crm_query", "Liste de fiches"],
    ["mcp__crm__crm_fetch_company_logo", "Logo de l'entreprise"],
    ["mcp__missions__missions_search", "Recherche dans le suivi de mission"],
    ["mcp__missions__missions_fetch", "Lecture d'une fiche"],
    ["mcp__missions__missions_query", "Liste de fiches"],
    ["mcp__missions__missions_create", "Écriture dans le suivi de mission"],
    ["mcp__missions__missions_update", "Écriture dans le suivi de mission"],
    ["mcp__portfolio__portfolio_update", "Écriture dans le portfolio"],
    ["mcp__crm__crm_delete", "Suppression dans le CRM"],
    ["mcp__missions__missions_delete", "Suppression dans le suivi de mission"],
    ["mcp__portfolio__portfolio_upload", "Dépôt dans le portfolio"],
    ["mcp__comptabilite__comptabilite_search", "Recherche dans la comptabilité"],
    ["mcp__comptabilite__comptabilite_update", "Écriture dans la comptabilité"],
    ["mcp__foo__foo_create", "Foo · foo create"],
    ["mcp__meteo__get_forecast", "Meteo · get forecast"],
    ["mcp__plugin_acme_acme__list_items", "Acme · list items"],
    ["mcp__plugin_acme-tools_weather_api__get_forecast", "Weather api · get forecast"],
    ["mcp__claude_ai_Gmail__search_threads", "Recherche dans Gmail"],
    ["mcp__gmail__get_thread", "Lecture d'un fil Gmail"],
    ["mcp__claude_ai_Gmail__unlabel_thread", "Retrait d'un libellé Gmail"],
    ["mcp__claude_ai_Gmail__create_draft", "Claude ai Gmail · create draft"],
    ["mcp__playwright__browser_click", "Navigateur"],
    // Les runs gardés d'avant le changement de nom du serveur.
    ["mcp__plugin_playwright_playwright__browser_click", "Navigateur"],
    ["Grep", "Recherche dans les fichiers"],
    ["Glob", "Recherche dans les fichiers"],
    ["Read", "Lecture d'un fichier"],
    ["Edit", "Écriture d'un fichier"],
    ["Write", "Écriture d'un fichier"],
    ["NotebookEdit", "Écriture d'un fichier"],
    ["Bash", "Commande"],
    ["mcp__jina__search_web", "Recherche web"],
    ["mcp__jina__read_url", "Lecture d'une page"],
    ["WebSearch", "Recherche web"],
    ["WebFetch", "Lecture d'une page"],
    ["SomeNewTool", "SomeNewTool"],
  ])("labels %s", (name, label) => {
    const result = toolLabel(name)

    expect(result).toBe(label)
  })
})

describe("stepTitle", () => {
  it.each<[string, Partial<ToolStep>, string | null, string, string | null]>([
    [
      "a named record read",
      { toolName: "mcp__crm__crm_fetch", target: entityTarget("lead") },
      "Jane Doe",
      "Jane Doe",
      "lead, lu",
    ],
    [
      "a feminine record written",
      { toolName: "mcp__comptabilite__comptabilite_update", target: entityTarget("invoice") },
      "F202701-1",
      "F202701-1",
      "facture, modifiée",
    ],
    [
      "a created record",
      { toolName: "mcp__crm__crm_create", target: entityTarget("company") },
      "Acme",
      "Acme",
      "entreprise, créée",
    ],
    [
      "a deleted record",
      { toolName: "mcp__crm__crm_delete", target: entityTarget("contact") },
      "Jane Doe",
      "Jane Doe",
      "contact, supprimé",
    ],
    [
      "an uploaded record",
      { toolName: "mcp__portfolio__portfolio_upload", target: entityTarget("project") },
      "Projet Acme",
      "Projet Acme",
      "projet, modifié",
    ],
    [
      "a write told by its record rather than its verb",
      {
        toolName: "mcp__crm__crm_create",
        target: entityTarget("opportunity"),
        written: "updated",
      },
      "Refonte Acme",
      "Refonte Acme",
      "opportunité, modifiée",
    ],
    [
      "a named record of a tool with its own verb",
      { toolName: "mcp__crm__crm_fetch_company_logo", target: entityTarget("company") },
      "Acme",
      "Acme",
      "entreprise",
    ],
    [
      "a record without a name",
      { toolName: "mcp__crm__crm_fetch", target: entityTarget("lead") },
      null,
      "Lecture d'une fiche",
      "lead",
    ],
    [
      "a record of an unknown type",
      { toolName: "mcp__crm__crm_fetch", target: entityTarget("spaceship") },
      null,
      "Lecture d'une fiche",
      "fiche",
    ],
    [
      "a list of records",
      { toolName: "mcp__crm__crm_query", target: entityTarget("lead", null) },
      null,
      "Liste de fiches",
      "lead",
    ],
    [
      "a file read",
      { toolName: "Read", target: file("src/export/csv.ts") },
      null,
      "src/export/csv.ts",
      "lu",
    ],
    [
      "a file written",
      { toolName: "Write", target: file("src/export/csv.ts") },
      null,
      "src/export/csv.ts",
      "modifié",
    ],
    [
      "a path of another tool",
      { toolName: "Grep", target: file("src/export") },
      null,
      "src/export",
      null,
    ],
    ["a read outside the working folder", { toolName: "Read" }, null, "Lecture d'un fichier", null],
    ["an edit without target", { toolName: "Edit" }, null, "Écriture d'un fichier", null],
    ["a file search", { toolName: "Glob" }, null, "Recherche dans les fichiers", null],
    [
      "a described command",
      { toolName: "Bash", label: "Lance les tests" },
      null,
      "Lance les tests",
      null,
    ],
    ["a command without description", { toolName: "Bash" }, null, "Commande", null],
    [
      "a skill",
      { toolName: "Skill", label: "crm-daily-review" },
      null,
      "crm-daily-review",
      "skill",
    ],
    ["a web search", { toolName: "WebSearch" }, null, "Recherche web", null],
    [
      "an app write without target",
      { toolName: "mcp__crm__crm_update" },
      null,
      "Écriture dans le CRM",
      null,
    ],
    [
      "an app upload without target",
      { toolName: "mcp__crm__crm_upload" },
      null,
      "Dépôt dans le CRM",
      null,
    ],
    [
      "an unknown tool",
      { toolName: "mcp__meteo__get_forecast" },
      null,
      "Meteo · get forecast",
      null,
    ],
  ])("titles %s", (_case, fields, recordLabel, title, description) => {
    const result = stepTitle(toolStep(fields), recordLabel)

    expect(result).toEqual({ title, description })
  })
})

describe("stepTitle of an unfinished step", () => {
  it.each(["running", "error", "stopped"] as const)(
    "keeps the record name and its type alone when the step is %s",
    (state) => {
      const step = toolStep({
        toolName: "mcp__crm__crm_delete",
        target: entityTarget("lead"),
        state,
      })

      const result = stepTitle(step, "Jane Doe")

      expect(result).toEqual({ title: "Jane Doe", description: "lead" })
    },
  )

  it.each(["running", "error", "stopped"] as const)(
    "keeps the path alone when the step is %s",
    (state) => {
      const step = toolStep({ toolName: "Write", target: file("src/export/csv.ts"), state })

      const result = stepTitle(step, null)

      expect(result).toEqual({ title: "src/export/csv.ts", description: null })
    },
  )
})

describe("isHiddenTool", () => {
  it.each([
    ["ToolSearch", true],
    ["WebSearch", false],
  ])("hides the internal tools only (%s)", (name, hidden) => {
    const result = isHiddenTool(name)

    expect(result).toBe(hidden)
  })
})
