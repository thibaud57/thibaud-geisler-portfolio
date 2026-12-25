import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { TooltipProvider } from "@/components/ui/tooltip"
import { devProjectIdSchema } from "@/lib/ids"
import type { DevProjectPageData } from "@/server/queries/dev-projects"

import { DevProjectLinksCard } from "./DevProjectLinksCard"

const project: DevProjectPageData = {
  id: devProjectIdSchema.parse("d1"),
  name: "Agent de veille",
  description: "Lit des flux et envoie des alertes.",
  status: "ACTIF",
  repo: "acme/agent-veille",
  siteUrl: null,
  journal: "to_write",
  publicProjects: [],
  details: null,
  version: "2027-01-04T09:00:00.000Z",
}

const renderCard = (props: Parameters<typeof DevProjectLinksCard>[0]) =>
  render(
    <TooltipProvider>
      <DevProjectLinksCard {...props} />
    </TooltipProvider>,
  )

const rows = () => screen.getAllByRole("listitem").map((row) => row.textContent)

describe("DevProjectLinksCard", () => {
  it("leads to the sessions and audits of the project with their counts", () => {
    renderCard({ project, counts: { sessionCount: 3, auditCount: 2, openFindings: 5 } })

    expect(rows().slice(-2)).toEqual([
      "Specs & docs:3 sessions",
      "Audits:2 audits · 5 constats ouverts",
    ])
    expect(screen.getByRole("link", { name: "Specs & docs" })).toHaveAttribute(
      "href",
      "/admin/dev/specs?projet=d1",
    )
    expect(screen.getByRole("link", { name: "Audits" })).toHaveAttribute(
      "href",
      "/admin/dev/audits?projet=d1",
    )
  })

  it("says there is no session nor audit yet", () => {
    renderCard({ project, counts: { sessionCount: 0, auditCount: 0, openFindings: 0 } })

    expect(rows().slice(-2)).toEqual(["Specs & docs:Aucune session", "Audits:Aucun audit"])
  })

  it("keeps the same links while the counts are being read", () => {
    renderCard({ project })

    expect(rows().slice(-2)).toEqual(["Specs & docs", "Audits"])
  })

  it("leads to neither for a project without a repository", () => {
    renderCard({ project: { ...project, repo: null } })

    expect(screen.queryByRole("link", { name: "Specs & docs" })).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Audits" })).not.toBeInTheDocument()
  })
})
