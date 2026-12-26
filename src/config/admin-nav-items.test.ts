import { describe, expect, it } from "vitest"

import {
  ADMIN_NAV_GROUPS,
  MISSION_NAV_LABEL,
  devProjectNavItems,
  entryHref,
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

  it.each([
    {
      said: "lists Board then Journal under Kanban and lands on the board",
      name: "Kanban",
      subItems: [
        { label: "Board", href: "/admin/dev/kanban/board" },
        { label: "Journal", href: "/admin/dev/kanban" },
      ],
      landing: "/admin/dev/kanban/board",
    },
    {
      said: "lists Constats then Audits under the Audits entry",
      name: "Audits",
      subItems: [
        { label: "Constats", href: "/admin/dev/audits/constats" },
        { label: "Audits", href: "/admin/dev/audits" },
      ],
      landing: "/admin/dev/audits/constats",
    },
  ])("$said", ({ name, subItems, landing }) => {
    const entries = ADMIN_NAV_GROUPS.flatMap((group) => ("items" in group ? group.items : []))
    const entry = entries.find(({ label }) => label === name)

    const href = entry?.href && entryHref({ href: entry.href, subItems: entry.subItems })

    expect(entry?.subItems).toEqual(subItems)
    expect(href).toBe(landing)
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

    expect(items.map((item) => item.label)).toEqual(["Facturation", "Achats", "Déclarations"])
    expect(items[1]?.href).toBe("/admin/achats")
  })

  it("lands on the full view of the budget", () => {
    const items = ADMIN_NAV_GROUPS.flatMap((group) => ("items" in group ? group.items : []))
    const budget = items.find((item) => item.label === "Budget")

    const landing = budget?.href && entryHref({ ...budget, href: budget.href })

    expect(landing).toBe("/admin/budget")
    expect(budget?.subItems?.map((item) => item.label)).toEqual([
      "Tout",
      "Perso",
      "Pro",
      "Prêts",
      "Versements",
    ])
    expect(budget?.subItems?.at(-1)?.href).toBe("/admin/budget/versements")
  })

  it("links Trésorerie first in Finances", () => {
    const group = ADMIN_NAV_GROUPS.find((candidate) => candidate.label === "Finances")
    const [first] = group && "items" in group ? group.items : []

    expect(first).toMatchObject({ label: "Trésorerie", href: "/admin/tresorerie" })
  })

  it("links Prévisionnel in Finances", () => {
    const group = ADMIN_NAV_GROUPS.find((candidate) => candidate.label === "Finances")
    const items = group && "items" in group ? group.items : []

    const forecast = items.find((item) => item.label === "Prévisionnel")

    expect(forecast?.href).toBe("/admin/previsionnel")
  })

  it("lists Dettes between Budget and Investissement", () => {
    const group = ADMIN_NAV_GROUPS.find((candidate) => candidate.label === "Finances")
    const items = group && "items" in group ? group.items : []

    expect(items.map((item) => item.label)).toEqual([
      "Trésorerie",
      "Prévisionnel",
      "Budget",
      "Dettes",
      "Investissement",
    ])
    expect(items[3]?.href).toBe("/admin/dettes")
  })

  it("lands on Placements, then lists Par année", () => {
    const items = ADMIN_NAV_GROUPS.flatMap((group) => ("items" in group ? group.items : []))
    const investment = items.find((item) => item.label === "Investissement")

    const landing = investment?.href && entryHref({ ...investment, href: investment.href })

    expect(landing).toBe("/admin/investissement")
    expect(investment?.subItems).toEqual([
      { label: "Placements", href: "/admin/investissement" },
      { label: "Par année", href: "/admin/investissement/annees" },
    ])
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
  it.each([
    {
      said: "builds one entry per active client with its mission and report sub-entries",
      clients: [{ id: ACME_ID, name: "Acme", logoFilename: null }],
      expected: [
        {
          label: "Acme",
          logoFilename: null,
          href: "/admin/missions/0193c0de-0000-7000-8000-000000000001",
          subItems: [
            { label: "Mission", href: "/admin/missions/0193c0de-0000-7000-8000-000000000001" },
            { label: "CRA", href: "/admin/missions/0193c0de-0000-7000-8000-000000000001/cra" },
          ],
        },
      ],
    },
    { said: "returns no entry without active client", clients: [], expected: [] },
  ])("$said", ({ clients, expected }) => {
    const items = missionNavItems(clients)

    expect(items).toEqual(expected)
  })
})

describe("devProjectNavItems", () => {
  it.each([
    {
      said: "lists Tous then the active projects under the Dev projects entry",
      projects: [
        { id: WATCH_ID, name: "Agent de veille" },
        { id: INBOX_ID, name: "Tri de boîte" },
      ],
      expected: [
        { label: "Tous", href: "/admin/dev/projets" },
        { label: "Agent de veille", href: `/admin/dev/projets/${WATCH_ID}` },
        { label: "Tri de boîte", href: `/admin/dev/projets/${INBOX_ID}` },
      ],
    },
    {
      said: "lists Tous alone without active project",
      projects: [],
      expected: [{ label: "Tous", href: "/admin/dev/projets" }],
    },
  ])("$said", ({ projects, expected }) => {
    const items = devProjectNavItems(projects)

    expect(items).toEqual(expected)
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
