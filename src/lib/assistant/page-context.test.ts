import { ADMIN_SOURCING_PATH } from "@/lib/admin/routes"

import { messageForAgent, pageContextLine } from "./page-context"

describe("pageContextLine", () => {
  it.each([
    [
      "names the open lead record",
      { pathname: "/admin/leads", detailId: "p-1" },
      "Page ouverte dans l'admin : Leads (/admin/leads), fiche lead p-1",
    ],
    [
      "names the page alone when no record is open",
      { pathname: "/admin/leads/chauds", detailId: null },
      "Page ouverte dans l'admin : Leads (/admin/leads/chauds)",
    ],
    [
      "names a sourcing candidate under the sourcing path rather than a lead",
      { pathname: ADMIN_SOURCING_PATH, detailId: "c-1" },
      `Page ouverte dans l'admin : Leads (${ADMIN_SOURCING_PATH}), fiche sourcing-candidate c-1`,
    ],
    [
      "omits the record on a page that is not a CRM list",
      { pathname: "/admin/projets", detailId: "p-1" },
      "Page ouverte dans l'admin : Projets (/admin/projets)",
    ],
    [
      "falls back to the admin space title with the path for an unknown page",
      { pathname: "/admin/inconnu", detailId: null },
      "Page ouverte dans l'admin : Espace admin (/admin/inconnu)",
    ],
  ])("%s", (_label, page, expected) => {
    const line = pageContextLine(page)

    expect(line).toBe(expected)
  })
})

describe("messageForAgent", () => {
  const line = "Page ouverte dans l'admin : Leads (/admin/leads)"

  it.each([
    [
      "puts the context line before the typed text",
      "Qualifie ce lead",
      `${line}\n\nQualifie ce lead`,
    ],
    ["sends the context line alone when the text is empty", "", line],
  ])("%s", (_label, text, expected) => {
    const message = messageForAgent(line, text)

    expect(message).toBe(expected)
  })
})
