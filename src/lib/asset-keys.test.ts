import { describe, expect, it } from "vitest"

import type { ActivityReportId, WorkstreamId } from "@/lib/ids"
import { validateAssetPath } from "@/server/assets/serve-asset"

import {
  activityReportDocumentKey,
  contractDocumentKey,
  deliverableFileKey,
  invoiceFileKey,
  isGuardedAssetKey,
  isOverwritableAssetKey,
  isProjectAssetKey,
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

describe("invoice keys", () => {
  it("guards invoice keys and keeps them valid asset paths", () => {
    const key = invoiceFileKey("0b9e6f2a", "pdf")

    expect(key).toBe("freelance/comptabilite/factures/0b9e6f2a.pdf")
    expect(isGuardedAssetKey(key)).toBe(true)
    expect(validateAssetPath(key.split("/")).ok).toBe(true)
  })
})

describe("isOverwritableAssetKey", () => {
  it.each([
    ["branding/portrait.jpg", true],
    ["documents/cv/cv-thibaud-geisler-fr.pdf", true],
    ["freelance/crm/entreprises/acme/logo.png", true],
    ["projets/client/acme/cover.webp", false],
    ["freelance/crm/autre/acme/logo.png", false],
  ])("answers %s with %s", (key, expected) => {
    const overwritable = isOverwritableAssetKey(key)

    expect(overwritable).toBe(expected)
  })
})

describe("isProjectAssetKey", () => {
  it.each(["projets/client/acme/cover.webp", "projets/personal/demo/shot-1.png"])(
    "accepts %s",
    (key) => {
      const accepted = isProjectAssetKey(key)

      expect(accepted).toBe(true)
    },
  )

  it.each([
    "projets/client/../../branding/portrait.jpg",
    "projets/client/acme/../cover.webp",
    "projets/client/acme/sub/cover.webp",
    "projets/client/cover.webp",
    "projets/client/acme/",
    "projets/other/acme/cover.webp",
    "branding/portrait.jpg",
  ])("refuses %s", (key) => {
    const accepted = isProjectAssetKey(key)

    expect(accepted).toBe(false)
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
