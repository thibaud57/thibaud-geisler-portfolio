import { describe, expect, it } from "vitest"

import { projectAssetFolder } from "./asset-keys"

describe("projectAssetFolder", () => {
  it.each([
    ["CLIENT", "projets/client"],
    ["PERSONAL", "projets/personal"],
  ] as const)("files a %s project under %s", (type, expected) => {
    const folder = projectAssetFolder(type)

    expect(folder).toBe(expected)
  })
})
