import { randomBytes } from "node:crypto"

import { describe, expect, it } from "vitest"

import { imageOf } from "@/testing/upload"

import { detectFileType } from "./file-check"

describe("detectFileType", () => {
  it.each([
    ["image/png", "png"],
    ["image/jpeg", "jpeg"],
    ["image/webp", "webp"],
  ] as const)("recognizes %s from its bytes", async (expected, format) => {
    const bytes = await imageOf(format)

    const type = await detectFileType(bytes)

    expect(type).toBe(expected)
  })

  it("recognizes a PDF from its header", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.7\n%%EOF")

    const type = await detectFileType(bytes)

    expect(type).toBe("application/pdf")
  })

  it("rejects an SVG although sharp can read it", async () => {
    const bytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
    )

    const type = await detectFileType(bytes)

    expect(type).toBeNull()
  })

  it("rejects bytes that are not a known file", async () => {
    const bytes = new Uint8Array(randomBytes(64))

    const type = await detectFileType(bytes)

    expect(type).toBeNull()
  })
})
