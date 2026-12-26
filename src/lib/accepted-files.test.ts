import { describe, expect, it } from "vitest"

import { acceptAttribute, acceptedFilesHint } from "./accepted-files"

describe("acceptAttribute", () => {
  it("prefixes each extension with a dot", () => {
    expect(acceptAttribute(["png", "pdf"])).toBe(".png,.pdf")
  })
})

describe("acceptedFilesHint", () => {
  it("merges jpg and jpeg into one format and states the size limit in Mo", () => {
    const hint = acceptedFilesHint(["png", "jpg", "jpeg", "webp", "pdf"], 8 * 1024 * 1024)

    expect(hint).toBe("PNG, JPG, WebP ou PDF · 8 Mo maximum")
  })

  it("states how many files a multiple drop takes before their size limit", () => {
    const hint = acceptedFilesHint(["png", "pdf"], 8 * 1024 * 1024, 5)

    expect(hint).toBe("PNG ou PDF · 5 fichiers au plus, 8 Mo maximum")
  })
})
