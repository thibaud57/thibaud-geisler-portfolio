import { describe, expect, it } from "vitest"

import { isHardcodedAssetKey } from "./asset-keys"
import { assetKeyMatchesQuery, buildAssetUrl, buildCvUrl, FIXED_ASSETS } from "./assets"

describe("buildAssetUrl", () => {
  it("serves a company logo through the public route despite its admin bucket", () => {
    const url = buildAssetUrl("freelance/crm/entreprises/acme/logo.png")

    expect(url).toBe("/api/assets/freelance/crm/entreprises/acme/logo.png")
  })

  it("keeps any other admin key behind the guarded route", () => {
    const url = buildAssetUrl("freelance/administration/contrat.pdf")

    expect(url).toBe("/admin/api/assets/freelance/administration/contrat.pdf")
  })
})

describe("assetKeyMatchesQuery", () => {
  const key = "projets/client/chatbot-agents-ia/cover.webp"

  it.each(["cover", "COVER.webp", "chatbot-agents", "projets/client"])(
    "matches on the file name or the folder for %s",
    (query) => {
      const result = assetKeyMatchesQuery(key, query)

      expect(result).toBe(true)
    },
  )

  it("matches the full key a detail view sends", () => {
    const result = assetKeyMatchesQuery(key, key)

    expect(result).toBe(true)
  })

  it("rejects a query that spans neither the name nor the folder", () => {
    const result = assetKeyMatchesQuery(key, "logo.png")

    expect(result).toBe(false)
  })
})

describe("FIXED_ASSETS", () => {
  it("names the seven files the site cites, all under the folders served without a name change", () => {
    const keys = Object.values(FIXED_ASSETS)

    expect(Object.keys(FIXED_ASSETS)).toEqual([
      "cv-fr",
      "cv-en",
      "portrait",
      "logo-light",
      "logo-dark",
      "favicon-light",
      "favicon-dark",
    ])
    expect(keys.filter((key) => !isHardcodedAssetKey(key))).toEqual([])
  })

  it.each([
    ["fr", FIXED_ASSETS["cv-fr"]],
    ["en", FIXED_ASSETS["cv-en"]],
  ] as const)("serves the %s CV from its fixed key", (locale, key) => {
    const url = buildCvUrl(locale)

    expect(url).toBe(`/api/assets/${key}`)
  })
})
