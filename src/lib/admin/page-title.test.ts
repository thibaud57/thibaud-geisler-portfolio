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

  it.each([
    "/admin/historique",
    `/admin/historique/${MISSION_ID}`,
    `/admin/historique/${MISSION_ID}/modifier`,
  ])("titles the history, an engagement page and its journal form Historique (%s)", (pathname) => {
    const title = adminPageTitleOf(pathname)

    expect(title).toBe("Historique")
  })

  it("keeps the title of a static entry", () => {
    const title = adminPageTitleOf("/admin/opportunites/en-cours")

    expect(title).toBe("Opportunités")
  })
})
