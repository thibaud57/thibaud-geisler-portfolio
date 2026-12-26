import { describe, expect, it } from "vitest"

import { adminPageTitleOf } from "@/lib/admin/page-title"

const MISSION_ID = "0193c0de-0000-7000-8000-000000000001"

describe("adminPageTitleOf", () => {
  it.each([
    [`/admin/missions/${MISSION_ID}`, "Suivi mission"],
    [`/admin/missions/${MISSION_ID}/cra`, "Suivi mission"],
    ["/admin/historique", "Historique"],
    [`/admin/historique/${MISSION_ID}`, "Historique"],
    ["/admin/dev/projets", "Projets"],
    [`/admin/dev/projets/${MISSION_ID}`, "Projets"],
    ["/admin/projets", "Projets"],
    ["/admin/dev/specs", "Specs & docs"],
    ["/admin/dev/kanban", "Kanban"],
    ["/admin/dev/kanban/board", "Kanban"],
    ["/admin/dev/audits", "Audits"],
    ["/admin/dev/audits/constats", "Audits"],
    [`/admin/dev/audits/${MISSION_ID}`, "Audits"],
    ["/admin/opportunites/en-cours", "Opportunités"],
  ])("titles the page %s as %s", (pathname, expected) => {
    const title = adminPageTitleOf(pathname)

    expect(title).toBe(expected)
  })
})
