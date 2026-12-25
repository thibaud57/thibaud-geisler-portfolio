import { describe, expect, it } from "vitest"

import {
  ADMIN_NAV_GROUPS,
  MISSION_NAV_LABEL,
  devProjectNavItems,
  entryHref,
  isAdminNavItemActive,
  missionNavItems,
} from "@/config/admin-nav-items"
import { BillingIcon } from "@/lib/icons"
import { companyIdSchema, devProjectIdSchema } from "@/lib/ids"

const ACME_ID = companyIdSchema.parse("0193c0de-0000-7000-8000-000000000001")
const WATCH_ID = devProjectIdSchema.parse("0193c0de-0000-7000-8000-000000000002")
const INBOX_ID = devProjectIdSchema.parse("0193c0de-0000-7000-8000-000000000003")

describe("ADMIN_NAV_GROUPS", () => {
  it("opens the Dev group with the Projets entry fed by the active projects", () => {
    const group = ADMIN_NAV_GROUPS.find((candidate) => candidate.label === "Dev")

    expect(group).toMatchObject({
      items: [{ label: "Projets", href: "/admin/dev/projets", devProjects: true }, {}, {}, {}],
    })
  })

  it("lists Specs & docs between Projets and Kanban in the Dev group", () => {
    const group = ADMIN_NAV_GROUPS.find((candidate) => candidate.label === "Dev")

    const labels = group && "items" in group ? group.items.map(({ label }) => label) : []

    expect(labels).toEqual(["Projets", "Specs & docs", "Kanban", "Audits"])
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

  it("lists Constats then Audits under the Audits entry", () => {
    const entries = ADMIN_NAV_GROUPS.flatMap((group) => ("items" in group ? group.items : []))
    const audits = entries.find(({ label }) => label === "Audits")

    const href = audits?.href && entryHref({ href: audits.href, subItems: audits.subItems })

    expect(audits?.subItems).toEqual([
      { label: "Constats", href: "/admin/dev/audits/constats" },
      { label: "Audits", href: "/admin/dev/audits" },
    ])
    expect(href).toBe("/admin/dev/audits/constats")
  })

  it("opens billing on active clients and lists the journal last", () => {
    const items = ADMIN_NAV_GROUPS.flatMap((group) => ("items" in group ? group.items : []))

    const billing = items.find((item) => item.label === "Facturation")

    expect(billing?.icon).toBe(BillingIcon)
    expect(billing?.subItems?.map((item) => item.label)).toEqual([
      "Clients actifs",
      "Année",
      "En attente",
      "Journal",
    ])
    expect(billing?.href && entryHref({ ...billing, href: billing.href })).toBe(
      "/admin/facturation/clients-actifs",
    )
  })

  it("opens declarations on URSSAF then lists VAT", () => {
    const items = ADMIN_NAV_GROUPS.flatMap((group) => ("items" in group ? group.items : []))

    const declarations = items.find((item) => item.label === "Déclarations")

    expect(declarations?.subItems?.map((item) => item.label)).toEqual(["URSSAF", "TVA"])
    expect(declarations?.href && entryHref({ ...declarations, href: declarations.href })).toBe(
      "/admin/declarations/urssaf",
    )
  })

  it("lists purchases between billing and declarations", () => {
    const group = ADMIN_NAV_GROUPS.find((candidate) => candidate.label === "Comptabilité")
    const items = group && "items" in group ? group.items : []

    const active = isAdminNavItemActive("/admin/achats", items[1]?.href ?? "")

    expect(items.map((item) => item.label)).toEqual(["Facturation", "Achats", "Déclarations"])
    expect(active).toBe(true)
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
