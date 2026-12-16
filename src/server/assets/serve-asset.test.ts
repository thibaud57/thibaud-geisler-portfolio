import { describe, expect, it } from "vitest"
import { validateAssetPath } from "./serve-asset"

describe("AssetPathSchema + validateAssetPath", () => {
  it("returns the segments and the joined key of a simple path", () => {
    const result = validateAssetPath(["test.png"])

    expect(result).toEqual({
      ok: true,
      segments: ["test.png"],
      joined: "test.png",
      extension: "png",
    })
  })

  it.each([
    ["a nested path", ["projets", "client", "projet-exemple", "logo.png"]],
    ["a hyphenated file name", ["projets", "client", "projet-exemple", "webapp-gestion-1.webp"]],
    ["five segments", ["a", "b", "c", "d", "e.webp"]],
    ["uppercase letters", ["Projets", "Client", "Photo.JPEG"]],
    ["a PDF under documents/cv", ["documents", "cv", "cv-thibaud-geisler-fr.pdf"]],
    ["an uppercase PDF extension", ["documents", "cv", "CV-TEST.PDF"]],
  ])("accepts %s", (_label, segments) => {
    const result = validateAssetPath(segments)

    expect(result.ok).toBe(true)
  })

  it.each([
    ["a parent directory segment", ["..", "etc", "passwd.png"]],
    ["a current directory segment", [".", "image.png"]],
    ["a parent directory segment in the middle", ["projets", "..", "secret.png"]],
    ["a slash inside a segment", ["sub/folder", "image.png"]],
    ["a backslash inside a segment", ["..\\file.png"]],
    ["a space", ["foo .png"]],
    ["an emoji", ["📷.png"]],
    ["an empty segment", [""]],
    ["no segment at all", []],
    ["an extension outside the allow-list", ["malware.exe"]],
    ["another extension outside the allow-list", ["doc.docx"]],
    ["an SVG, served inline it would run its script", ["branding", "logo.svg"]],
    ["a name that is only an extension", ["pdf"]],
    ["a segment starting with a dot", [".htaccess"]],
    ["more than 5 segments", ["a", "b", "c", "d", "e", "f.png"]],
    ["an extension on a folder instead of the last segment", ["projets.png", "client", "logo"]],
  ])("rejects %s", (_label, segments) => {
    const result = validateAssetPath(segments)

    expect(result.ok).toBe(false)
  })

  it("rejects a key longer than the 1024 characters R2 accepts", () => {
    const result = validateAssetPath(["documents", `${"a".repeat(1100)}.pdf`])

    expect(result).toEqual({ ok: false, error: "Chemin trop long" })
  })
})

describe("validateAssetPath extension", () => {
  it.each([
    ["a.png", "png"],
    ["a.jpg", "jpg"],
    ["a.jpeg", "jpeg"],
    ["a.webp", "webp"],
    ["a.pdf", "pdf"],
    ["Test.PNG", "png"],
    ["CV.PDF", "pdf"],
  ])("reads the extension of %s", (filename, expected) => {
    const result = validateAssetPath([filename])

    expect(result).toMatchObject({ ok: true, extension: expected })
  })
})
