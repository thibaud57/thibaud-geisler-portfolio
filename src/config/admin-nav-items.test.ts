import { describe, expect, it } from "vitest"

import { missionNavItems } from "@/config/admin-nav-items"
import { companyIdSchema } from "@/lib/ids"

const ACME_ID = companyIdSchema.parse("0193c0de-0000-7000-8000-000000000001")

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
