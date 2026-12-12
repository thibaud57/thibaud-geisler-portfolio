import { describe, expect, it } from "vitest"

import { isOverwritableAssetKey, isProjectAssetKey, projectAssetFolder } from "./asset-keys"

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
