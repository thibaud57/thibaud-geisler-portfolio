import { describe, expect, it } from "vitest"

import type { ActivityReportId, WorkstreamId } from "@/lib/ids"
import { validateAssetPath } from "@/server/assets/serve-asset"

import {
  activityReportDocumentKey,
  contractDocumentKey,
  deliverableFileKey,
  isGuardedAssetKey,
  projectAssetFolder,
} from "./asset-keys"

describe("mission keys", () => {
  it("builds mission keys guarded by the admin route", () => {
    const reportId = "report1" as ActivityReportId
    const keys = [
      contractDocumentKey("0b9e6f2a", "pdf"),
      activityReportDocumentKey(reportId, "0b9e6f2a", "png"),
    ]

    expect(keys).toEqual([
      "freelance/missions/pieces/0b9e6f2a.pdf",
      "freelance/missions/cra/report1/0b9e6f2a.png",
    ])
    expect(keys.map(isGuardedAssetKey)).toEqual([true, true])
    expect(keys.map((key) => validateAssetPath(key.split("/")).ok)).toEqual([true, true])
  })

  it("builds a deliverable key under livrables, guarded by the admin route", () => {
    const key = deliverableFileKey("workstream1" as WorkstreamId, "0b9e6f2a", "pptx")

    expect(key).toBe("freelance/missions/livrables/workstream1/0b9e6f2a.pptx")
    expect(key.startsWith("freelance/missions/livrables/")).toBe(true)
    expect(isGuardedAssetKey(key)).toBe(true)
  })
})

describe("projectAssetFolder", () => {
  it.each([
    ["CLIENT", "projets/client"],
    ["PERSONAL", "projets/personal"],
  ] as const)("files a %s project under %s", (type, expected) => {
    const folder = projectAssetFolder(type)

    expect(folder).toBe(expected)
  })
})
