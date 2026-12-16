import { describe, expect, it } from "vitest"

import { companyIdSchema, opportunityIdSchema } from "@/lib/ids"

import { isMissionEntity, missionRecordHref, missionRecordPath } from "./record-links"

const companyId = companyIdSchema.parse("company-acme")
const opportunityId = opportunityIdSchema.parse("mission-1")

describe("missionRecordHref", () => {
  it("joins the mission and the detail", () => {
    const href = missionRecordHref({ companyId, opportunityId, tab: "mission", detailId: "ws-1" })

    expect(href).toBe("/admin/missions/company-acme?mission=mission-1&detail=ws-1")
  })

  it("keeps the mission alone without detail", () => {
    const href = missionRecordHref({ companyId, opportunityId, tab: "mission", detailId: null })

    expect(href).toBe("/admin/missions/company-acme?mission=mission-1")
  })

  it("targets the reports tab for a report", () => {
    const href = missionRecordHref({ companyId, opportunityId, tab: "reports", detailId: "cra-1" })

    expect(href).toBe("/admin/missions/company-acme/cra?mission=mission-1&detail=cra-1")
  })
})

describe("missionRecordPath", () => {
  it("builds the redirect page address of a record", () => {
    const path = missionRecordPath("workstream-task", "t-1")

    expect(path).toBe("/admin/missions/fiche/workstream-task/t-1")
  })
})

describe("isMissionEntity", () => {
  it.each(["mission", "phase", "activity-report", "workstream", "workstream-note"])(
    "accepts %s",
    (entity) => {
      const result = isMissionEntity(entity)

      expect(result).toBe(true)
    },
  )

  it.each(["company", "lead", "", "Mission"])("refuses %j", (entity) => {
    const result = isMissionEntity(entity)

    expect(result).toBe(false)
  })
})
