import { toolLabel } from "./tool-labels"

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
    ["mcp__foo__foo_create", "mcp__foo__foo_create"],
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
