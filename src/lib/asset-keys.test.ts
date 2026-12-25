import { describe, expect, it } from "vitest"

import type { ActivityReportId } from "@/lib/ids"
import { validateAssetPath } from "@/server/assets/serve-asset"

import {
  activityReportDocumentKey,
  contractDocumentKey,
  declarationFileKey,
  invoiceFileKey,
  isAdminAssetKey,
  isGuardedAssetKey,
  isOverwritableAssetKey,
  isProjectAssetKey,
  loanDocumentKey,
  placementReportKey,
  projectAssetFolder,
  purchaseFileKey,
  storedFolderOf,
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
})

describe("storedFolderOf", () => {
  it("finds the folder of a file, however deep it is stored", () => {
    const keys = [
      "branding/portrait.jpg",
      "projets/client/acme/cover.webp",
      activityReportDocumentKey("report1" as ActivityReportId, "0b9e6f2a", "png"),
    ]

    const labels = keys.map((key) => storedFolderOf(key)?.label)

    expect(labels).toEqual(["Branding", "Projets client", "Relevés de CRA"])
  })

  it("leaves a key outside the declared folders without a folder", () => {
    expect(storedFolderOf("inconnu/fichier.png")).toBeNull()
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

describe("declaration keys", () => {
  it("guards declaration keys, keeps them valid asset paths and files them in their folder", () => {
    const key = declarationFileKey("0192f3a0-eeee-7000-8000-000000000005", "png")

    expect(key).toBe("freelance/comptabilite/declarations/0192f3a0-eeee-7000-8000-000000000005.png")
    expect(isGuardedAssetKey(key)).toBe(true)
    expect(validateAssetPath(key.split("/")).ok).toBe(true)
    expect(storedFolderOf(key)).toMatchObject({ domain: "Comptabilité", label: "Déclarations" })
  })
})

describe("purchase keys", () => {
  it("guards purchase keys, keeps them valid asset paths and files them in their folder", () => {
    const key = purchaseFileKey("0192f3a0-eeee-7000-8000-000000000006", "pdf")

    expect(key).toBe("freelance/comptabilite/achats/0192f3a0-eeee-7000-8000-000000000006.pdf")
    expect(isGuardedAssetKey(key)).toBe(true)
    expect(validateAssetPath(key.split("/")).ok).toBe(true)
    expect(storedFolderOf(key)).toMatchObject({ domain: "Comptabilité", label: "Achats" })
  })
})

describe("loan document keys", () => {
  it("keeps loan documents in the private folder", () => {
    const key = loanDocumentKey("0192f3a0-eeee-7000-8000-000000000007", "pdf")

    expect(key).toBe("freelance/finances/dettes/0192f3a0-eeee-7000-8000-000000000007.pdf")
    expect(isAdminAssetKey(key)).toBe(true)
    expect(isGuardedAssetKey(key)).toBe(true)
    expect(validateAssetPath(key.split("/")).ok).toBe(true)
    expect(storedFolderOf(key)).toMatchObject({ domain: "Finances", label: "Documents de prêt" })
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

describe("placement report keys", () => {
  it("keeps placement reports in the private folder", () => {
    const key = placementReportKey("0192f3a0-ffff-7000-8000-000000000008", "pdf")

    expect(key).toBe("freelance/finances/placements/0192f3a0-ffff-7000-8000-000000000008.pdf")
    expect(isGuardedAssetKey(key)).toBe(true)
    expect(validateAssetPath(key.split("/")).ok).toBe(true)
    expect(storedFolderOf(key)).toMatchObject({
      domain: "Finances",
      label: "Rapports de placement",
    })
  })
})
