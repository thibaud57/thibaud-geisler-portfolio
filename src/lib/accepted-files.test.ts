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
})
