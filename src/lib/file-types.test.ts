import { describe, expect, it } from "vitest"

import { extensionIn, fileExtensionOf, isImageExtension, mimeTypesOf } from "./file-types"

describe("fileExtensionOf", () => {
  it.each([
    ["Plan.PPTX", "pptx"],
    ["archive.tar.gz", "gz"],
    ["cover.webp", "webp"],
  ])("reads the extension of %s", (name, expected) => {
    const extension = fileExtensionOf(name)

    expect(extension).toBe(expected)
  })

  it.each([["README"], [".pdf"], ["dossier.v2/fichier"]])("finds no extension in %s", (name) => {
    const extension = fileExtensionOf(name)

    expect(extension).toBeNull()
  })
})

describe("extensionIn", () => {
  const subset = ["png", "pdf"] as const

  it("finds a file whose extension is in the subset", () => {
    const extension = extensionIn(subset, "Contrat.PDF")

    expect(extension).toBe("pdf")
  })

  it("refuses an extension the catalogue knows but the subset leaves out", () => {
    const extension = extensionIn(subset, "plan.docx")

    expect(extension).toBeNull()
  })
})

describe("mimeTypesOf", () => {
  it("lists the MIME type of each extension of the subset", () => {
    const types = mimeTypesOf(["png", "jpg", "pdf"])

    expect(types).toEqual(["image/png", "image/jpeg", "application/pdf"])
  })
})

describe("isImageExtension", () => {
  it.each([
    ["png", true],
    ["svg", true],
    ["pdf", false],
    ["docx", false],
  ] as const)("tells whether %s is an image: %s", (extension, expected) => {
    const result = isImageExtension(extension)

    expect(result).toBe(expected)
  })
})
