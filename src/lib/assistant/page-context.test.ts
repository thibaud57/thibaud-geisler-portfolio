import {
  ADMIN_BUDGET_PATH,
  ADMIN_LOANS_PATH,
  ADMIN_PLACEMENTS_PATH,
  ADMIN_SOURCING_PATH,
  ADMIN_TREASURY_PATH,
} from "@/lib/admin/routes"

import { messageForAgent, pageContextLine } from "./page-context"

describe("pageContextLine", () => {
  it.each([
    [
      "names the open lead record",
      { pathname: "/admin/leads", detailId: "p-1", pageRecord: null },
      "Page ouverte dans l'admin : Leads (/admin/leads), fiche lead p-1",
    ],
    [
      "names the page alone when no record is open",
      { pathname: "/admin/leads/chauds", detailId: null, pageRecord: null },
      "Page ouverte dans l'admin : Leads (/admin/leads/chauds)",
    ],
    [
      "names a sourcing candidate under the sourcing path rather than a lead",
      { pathname: ADMIN_SOURCING_PATH, detailId: "c-1", pageRecord: null },
      `Page ouverte dans l'admin : Leads (${ADMIN_SOURCING_PATH}), fiche sourcing-candidate c-1`,
    ],
    [
      "omits the record on a page that lists no record",
      { pathname: "/admin/projets", detailId: "p-1", pageRecord: null },
      "Page ouverte dans l'admin : Projets (/admin/projets)",
    ],
    [
      "prefers the published entity over the path one",
      {
        pathname: "/admin/missions/c-1",
        detailId: "w-1",
        detailEntity: "workstream" as const,
        pageRecord: null,
      },
      "Page ouverte dans l'admin : Suivi mission (/admin/missions/c-1), fiche workstream w-1",
    ],
    [
      "names a mission on a mission page without published entity",
      { pathname: "/admin/missions/c-1", detailId: "m-1", pageRecord: null },
      "Page ouverte dans l'admin : Suivi mission (/admin/missions/c-1), fiche mission m-1",
    ],
    [
      "names no record when none is published, whatever the entity",
      {
        pathname: "/admin/missions/c-1",
        detailId: null,
        detailEntity: "workstream" as const,
        pageRecord: null,
      },
      "Page ouverte dans l'admin : Suivi mission (/admin/missions/c-1)",
    ],
    [
      "names the page record alone when no detail is kept",
      {
        pathname: "/admin/missions/c-1",
        detailId: null,
        pageRecord: { id: "m-1", entity: "mission" as const },
      },
      "Page ouverte dans l'admin : Suivi mission (/admin/missions/c-1), fiche mission m-1",
    ],
    [
      "names the page record then the detail record kept on the page",
      {
        pathname: "/admin/missions/c-1",
        detailId: "w-1",
        detailEntity: "workstream" as const,
        pageRecord: { id: "m-1", entity: "mission" as const },
      },
      "Page ouverte dans l'admin : Suivi mission (/admin/missions/c-1), fiche mission m-1, fiche workstream w-1",
    ],
    [
      "names the engagement journal record on its page",
      {
        pathname: "/admin/historique/o-1",
        detailId: null,
        pageRecord: { id: "o-1", entity: "engagement-journal" as const },
      },
      "Page ouverte dans l'admin : Historique (/admin/historique/o-1), fiche engagement-journal o-1",
    ],
    [
      "names the invoice open on the billing journal",
      { pathname: "/admin/facturation", detailId: "i-1", pageRecord: null },
      "Page ouverte dans l'admin : Facturation (/admin/facturation), fiche invoice i-1",
    ],
    [
      "names the invoice open on a billing view",
      { pathname: "/admin/facturation/en-attente", detailId: "i-1", pageRecord: null },
      "Page ouverte dans l'admin : Facturation (/admin/facturation/en-attente), fiche invoice i-1",
    ],
    [
      "names the open URSSAF declaration by its period key",
      { pathname: "/admin/declarations/urssaf", detailId: "urssaf:2027-02", pageRecord: null },
      "Page ouverte dans l'admin : Déclarations (/admin/declarations/urssaf), fiche urssaf-declaration urssaf:2027-02",
    ],
    [
      "names the open VAT declaration by its period key",
      {
        pathname: "/admin/declarations/tva",
        detailId: "vat:CA3_MENSUELLE:2027-01-01",
        pageRecord: null,
      },
      "Page ouverte dans l'admin : Déclarations (/admin/declarations/tva), fiche vat-declaration vat:CA3_MENSUELLE:2027-01-01",
    ],
    [
      "falls back to the admin space title with the path for an unknown page",
      { pathname: "/admin/inconnu", detailId: null, pageRecord: null },
      "Page ouverte dans l'admin : Espace admin (/admin/inconnu)",
    ],
  ])("%s", (_label, page, expected) => {
    const line = pageContextLine(page)

    expect(line).toBe(expected)
  })

  it("names the open expense, loan, placement and bank account", () => {
    const id = "0192f2c0-0000-7000-8000-0000000000a1"
    const paths = [ADMIN_BUDGET_PATH, ADMIN_LOANS_PATH, ADMIN_PLACEMENTS_PATH, ADMIN_TREASURY_PATH]

    const lines = paths.map((pathname) =>
      pageContextLine({ pathname, detailId: id, pageRecord: null }),
    )

    expect(lines).toEqual([
      `Page ouverte dans l'admin : Budget (/admin/budget), fiche expense ${id}`,
      `Page ouverte dans l'admin : Dettes (/admin/dettes), fiche loan ${id}`,
      `Page ouverte dans l'admin : Investissement (/admin/investissement), fiche placement ${id}`,
      `Page ouverte dans l'admin : Trésorerie (/admin/tresorerie), fiche bank-account ${id}`,
    ])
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
