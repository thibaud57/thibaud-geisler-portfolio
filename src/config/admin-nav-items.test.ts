import { describe, expect, it } from "vitest"

import {
  ADMIN_NAV_GROUPS,
  entryHref,
  MISSION_NAV_LABEL,
  missionNavItems,
} from "@/config/admin-nav-items"
import { BillingIcon } from "@/lib/icons"
import { companyIdSchema } from "@/lib/ids"

const ACME_ID = companyIdSchema.parse("0193c0de-0000-7000-8000-000000000001")

describe("ADMIN_NAV_GROUPS", () => {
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
