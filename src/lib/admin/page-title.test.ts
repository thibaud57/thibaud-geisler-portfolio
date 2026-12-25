import { describe, expect, it } from "vitest"

import { adminPageTitleOf } from "@/lib/admin/page-title"

const MISSION_ID = "0193c0de-0000-7000-8000-000000000001"

describe("adminPageTitleOf", () => {
  it.each([`/admin/missions/${MISSION_ID}`, `/admin/missions/${MISSION_ID}/cra`])(
    "titles the mission pages Suivi mission (%s)",
    (pathname) => {
      const title = adminPageTitleOf(pathname)

      expect(title).toBe("Suivi mission")
    },
  )

  it.each(["/admin/historique", `/admin/historique/${MISSION_ID}`])(
    "titles the history and an engagement page Historique (%s)",
    (pathname) => {
      const title = adminPageTitleOf(pathname)

      expect(title).toBe("Historique")
    },
  )

  it.each(["/admin/dev/projets", `/admin/dev/projets/${MISSION_ID}`, "/admin/projets"])(
    "titles the public and the development project pages Projets (%s)",
    (pathname) => {
      const title = adminPageTitleOf(pathname)

      expect(title).toBe("Projets")
    },
  )

  it("titles the spec sessions page Specs & docs", () => {
    const title = adminPageTitleOf("/admin/dev/specs")

    expect(title).toBe("Specs & docs")
  })

  it.each(["/admin/dev/kanban", "/admin/dev/kanban/board"])(
    "titles both Kanban views Kanban (%s)",
    (pathname) => {
      const title = adminPageTitleOf(pathname)

      expect(title).toBe("Kanban")
    },
  )

  it.each(["/admin/dev/audits", "/admin/dev/audits/constats", `/admin/dev/audits/${MISSION_ID}`])(
    "titles the audit and finding pages Audits (%s)",
    (pathname) => {
      const title = adminPageTitleOf(pathname)

      expect(title).toBe("Audits")
    },
  )

  it("keeps the title of a static entry", () => {
    const title = adminPageTitleOf("/admin/opportunites/en-cours")

    expect(title).toBe("Opportunités")
  })
})
