import { ADMIN_SOURCING_PATH } from "@/lib/admin/routes"

import { messageForAgent, pageContextLine } from "./page-context"

describe("pageContextLine", () => {
  it("names the open lead record", () => {
    const line = pageContextLine({ pathname: "/admin/leads", detailId: "p-1" })

    expect(line).toBe("Page ouverte dans l'admin : Leads (/admin/leads), fiche lead p-1")
  })

  it("names the page alone when no record is open", () => {
    const line = pageContextLine({ pathname: "/admin/leads/chauds", detailId: null })

    expect(line).toBe("Page ouverte dans l'admin : Leads (/admin/leads/chauds)")
  })

  it("names a sourcing candidate under the sourcing path rather than a lead", () => {
    const line = pageContextLine({ pathname: ADMIN_SOURCING_PATH, detailId: "c-1" })

    expect(line).toBe(
      `Page ouverte dans l'admin : Leads (${ADMIN_SOURCING_PATH}), fiche sourcing-candidate c-1`,
    )
  })

  it("omits the record on a page that is not a CRM list", () => {
    const line = pageContextLine({ pathname: "/admin/projets", detailId: "p-1" })

    expect(line).toBe("Page ouverte dans l'admin : Projets (/admin/projets)")
  })

  it("falls back to the admin space title with the path for an unknown page", () => {
    const line = pageContextLine({ pathname: "/admin/inconnu", detailId: null })

    expect(line).toBe("Page ouverte dans l'admin : Espace admin (/admin/inconnu)")
  })
})

describe("messageForAgent", () => {
  it("puts the context line before the typed text", () => {
    const line = "Page ouverte dans l'admin : Leads (/admin/leads)"

    const message = messageForAgent(line, "Qualifie ce lead")

    expect(message).toBe(`${line}\n\nQualifie ce lead`)
  })

  it("sends the context line alone when the text is empty", () => {
    const line = "Page ouverte dans l'admin : Leads (/admin/leads)"

    const message = messageForAgent(line, "")

    expect(message).toBe(line)
  })
})
