import { describe, expect, it } from "vitest"

import {
  ADMIN_NAV_GROUPS,
  MISSION_NAV_LABEL,
  devProjectNavItems,
  entryHref,
  missionNavItems,
} from "@/config/admin-nav-items"
import { companyIdSchema, devProjectIdSchema } from "@/lib/ids"

const ACME_ID = companyIdSchema.parse("0193c0de-0000-7000-8000-000000000001")
const WATCH_ID = devProjectIdSchema.parse("0193c0de-0000-7000-8000-000000000002")
const INBOX_ID = devProjectIdSchema.parse("0193c0de-0000-7000-8000-000000000003")

describe("ADMIN_NAV_GROUPS", () => {
  it("opens the Dev group with the Projets entry fed by the active projects", () => {
    const group = ADMIN_NAV_GROUPS.find((candidate) => candidate.label === "Dev")

    expect(group).toMatchObject({
      items: [{ label: "Projets", href: "/admin/dev/projets", devProjects: true }, {}, {}],
    })
  })

  it("lists Board then Journal under Kanban and lands on the board", () => {
    const entries = ADMIN_NAV_GROUPS.flatMap((group) => ("items" in group ? group.items : []))

    const kanban = entries.find(({ label }) => label === "Kanban")

    const href = kanban?.href && entryHref({ href: kanban.href, subItems: kanban.subItems })

    expect(kanban?.subItems).toEqual([
      { label: "Board", href: "/admin/dev/kanban/board" },
      { label: "Journal", href: "/admin/dev/kanban" },
    ])
    expect(href).toBe("/admin/dev/kanban/board")
  })

  it("ends the mission group with the Historique entry", () => {
    const group = ADMIN_NAV_GROUPS.find((candidate) => "missionClients" in candidate)

    expect(group).toMatchObject({
      label: MISSION_NAV_LABEL,
      footerItems: [{ label: "Historique", href: "/admin/historique" }],
    })
  })
})

describe("missionNavItems", () => {
  it("builds one entry per active client with its mission and report sub-entries", () => {
    const clients = [{ id: ACME_ID, name: "Acme", logoFilename: null }]

    const items = missionNavItems(clients)

    expect(items).toEqual([
      {
        label: "Acme",
        logoFilename: null,
        href: "/admin/missions/0193c0de-0000-7000-8000-000000000001",
        subItems: [
          { label: "Mission", href: "/admin/missions/0193c0de-0000-7000-8000-000000000001" },
          { label: "CRA", href: "/admin/missions/0193c0de-0000-7000-8000-000000000001/cra" },
        ],
      },
    ])
  })

  it("returns no entry without active client", () => {
    const items = missionNavItems([])

    expect(items).toEqual([])
  })
})

describe("devProjectNavItems", () => {
  it("lists Tous then the active projects under the Dev projects entry", () => {
    const projects = [
      { id: WATCH_ID, name: "Agent de veille" },
      { id: INBOX_ID, name: "Tri de boîte" },
    ]

    const items = devProjectNavItems(projects)

    expect(items).toEqual([
      { label: "Tous", href: "/admin/dev/projets" },
      { label: "Agent de veille", href: `/admin/dev/projets/${WATCH_ID}` },
      { label: "Tri de boîte", href: `/admin/dev/projets/${INBOX_ID}` },
    ])
  })

  it("lists Tous alone without active project", () => {
    const items = devProjectNavItems([])

    expect(items).toEqual([{ label: "Tous", href: "/admin/dev/projets" }])
  })

  it("keeps two active projects of the same name as two entries", () => {
    const projects = [
      { id: WATCH_ID, name: "Agent de veille" },
      { id: INBOX_ID, name: "Agent de veille" },
    ]

    const items = devProjectNavItems(projects)

    expect(items.slice(1).map(({ href }) => href)).toEqual([
      `/admin/dev/projets/${WATCH_ID}`,
      `/admin/dev/projets/${INBOX_ID}`,
    ])
  })
})
