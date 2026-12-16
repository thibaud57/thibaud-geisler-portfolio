import { randomBytes } from "node:crypto"

import { describe, expect, it, vi } from "vitest"

import { icoBytes, ooxmlOf, pdfBytes, svgBytes, textBytes, utf8, zipOf } from "@/testing/files"
import { imageOf } from "@/testing/upload"

import { MAX_FILE_BYTES } from "@/lib/file-limits"

import { checkDeposit, detectFileType, proveFileType } from "./file-proof"

describe("proveFileType", () => {
  it.each([
    ["png", "png"],
    ["jpg", "jpeg"],
    ["jpeg", "jpeg"],
    ["webp", "webp"],
    ["gif", "gif"],
  ] as const)("proves a .%s from the %s image it holds", async (extension, format) => {
    const bytes = await imageOf(format)

    const proven = await proveFileType(bytes, extension)

    expect(proven).toBe(true)
  })

  it("refuses an image whose format differs from the extension", async () => {
    const bytes = await imageOf("jpeg")

    const proven = await proveFileType(bytes, "png")

    expect(proven).toBe(false)
  })

  it("refuses a PDF announced as a png", async () => {
    const proven = await proveFileType(pdfBytes(), "png")

    expect(proven).toBe(false)
  })

  it("proves a PDF from its signature", async () => {
    const proven = await proveFileType(pdfBytes(), "pdf")

    expect(proven).toBe(true)
  })

  it("proves a PDF whose signature follows a few leading bytes", async () => {
    const bytes = new Uint8Array([...utf8("\r\n\r\n"), ...pdfBytes()])

    const proven = await proveFileType(bytes, "pdf")

    expect(proven).toBe(true)
  })

  it("refuses a PDF whose signature starts after the first 1024 bytes", async () => {
    const bytes = new Uint8Array([...new Uint8Array(1024).fill(32), ...pdfBytes()])

    const proven = await proveFileType(bytes, "pdf")

    expect(proven).toBe(false)
  })

  it("refuses random bytes whatever the extension", async () => {
    // Un octet NUL en tête : sans lui, des octets aléatoires passeraient pour du texte dans 3 cas sur 4.
    const bytes = new Uint8Array([0xff, 0, ...randomBytes(62)])

    const proven = await Promise.all(
      (["png", "pdf", "docx", "csv", "svg", "ico"] as const).map((extension) =>
        proveFileType(bytes, extension),
      ),
    )

    expect(proven).toEqual([false, false, false, false, false, false])
  })

  it.each(["docx", "xlsx", "pptx"] as const)("proves a %s from its main part", async (format) => {
    const proven = await proveFileType(ooxmlOf(format), format)

    expect(proven).toBe(true)
  })

  it("refuses an Office document opened under another Office extension", async () => {
    const proven = await proveFileType(ooxmlOf("xlsx"), "docx")

    expect(proven).toBe(false)
  })

  it("refuses a plain ZIP without the Office content types", async () => {
    const bytes = zipOf([{ name: "notes.txt", content: "bonjour" }])

    const proven = await proveFileType(bytes, "docx")

    expect(proven).toBe(false)
  })

  it("refuses a docx whose bytes are plain text", async () => {
    const proven = await proveFileType(textBytes("simple texte"), "docx")

    expect(proven).toBe(false)
  })

  it("refuses a truncated ZIP", async () => {
    const bytes = ooxmlOf("docx").slice(0, 60)

    const proven = await proveFileType(bytes, "docx")

    expect(proven).toBe(false)
  })

  it.each(["csv", "txt", "md"] as const)("proves a %s made of UTF-8 text", async (extension) => {
    const proven = await proveFileType(textBytes("accentué : é, ç, œ\n"), extension)

    expect(proven).toBe(true)
  })

  it("refuses text holding a NUL byte", async () => {
    const proven = await proveFileType(new Uint8Array([97, 0, 98]), "txt")

    expect(proven).toBe(false)
  })

  it("proves a Windows-1252 csv, as a French Excel saves it", async () => {
    const bytes = new Uint8Array([
      ...utf8("nom;prix\n"),
      0x43,
      0xe9,
      0x72,
      0xe9,
      0x61,
      0x6c,
      0x3b,
      0xe0,
      0x0a,
    ])

    const proven = await proveFileType(bytes, "csv")

    expect(proven).toBe(true)
  })

  it.each([
    ["little-endian", [0xff, 0xfe, 0x61, 0x00, 0x62, 0x00]],
    ["big-endian", [0xfe, 0xff, 0x00, 0x61, 0x00, 0x62]],
  ])("proves a UTF-16 txt with a %s BOM", async (_label, bytes) => {
    const proven = await proveFileType(new Uint8Array(bytes), "txt")

    expect(proven).toBe(true)
  })

  it("refuses a PNG announced as a txt", async () => {
    const proven = await proveFileType(await imageOf("png"), "txt")

    expect(proven).toBe(false)
  })

  it("refuses an image announced as a csv", async () => {
    const proven = await proveFileType(await imageOf("png"), "csv")

    expect(proven).toBe(false)
  })

  it("proves an SVG from its root element", async () => {
    const proven = await proveFileType(svgBytes(), "svg")

    expect(proven).toBe(true)
  })

  it("proves an SVG behind an XML declaration, a comment and a doctype", async () => {
    const bytes = utf8(
      '﻿<?xml version="1.0"?>\n<!-- logo -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg xmlns="http://www.w3.org/2000/svg"/>',
    )

    const proven = await proveFileType(bytes, "svg")

    expect(proven).toBe(true)
  })

  it.each([
    ["an HTML page", "<html><body><svg/></body></html>"],
    ["a root that only starts like svg", "<svgfoo/>"],
    ["plain text", "juste du texte"],
  ])("refuses %s as an SVG", async (_label, text) => {
    const proven = await proveFileType(utf8(text), "svg")

    expect(proven).toBe(false)
  })

  it("proves an SVG behind a doctype with an internal subset, as Illustrator writes it", async () => {
    const bytes = utf8(
      '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [\n\t<!ENTITY ns_svg "http://www.w3.org/2000/svg">\n]>\n<svg xmlns="&ns_svg;"/>',
    )

    const proven = await proveFileType(bytes, "svg")

    expect(proven).toBe(true)
  })

  it("refuses an SVG whose root follows more than 64 KiB of prologue", async () => {
    const bytes = utf8(`<!--${" ".repeat(64 * 1024)}--><svg/>`)

    const proven = await proveFileType(bytes, "svg")

    expect(proven).toBe(false)
  })

  it("proves an ICO from its header", async () => {
    const proven = await proveFileType(icoBytes(), "ico")

    expect(proven).toBe(true)
  })

  it("refuses a PNG announced as an ico", async () => {
    const proven = await proveFileType(await imageOf("png"), "ico")

    expect(proven).toBe(false)
  })
})

describe("detectFileType", () => {
  it("names the first candidate whose proof holds", async () => {
    const bytes = await imageOf("jpeg")

    const detected = await detectFileType(bytes, ["png", "jpg", "jpeg"])

    expect(detected).toBe("jpg")
  })

  it("names nothing when no candidate holds", async () => {
    const detected = await detectFileType(pdfBytes(), ["png", "jpg"])

    expect(detected).toBeNull()
  })
})

describe("checkDeposit", () => {
  const depositOf = (bytes: Uint8Array) => ({
    size: bytes.byteLength,
    read: () => Promise.resolve(bytes),
  })

  it("hands back the bytes it proved", async () => {
    const bytes = pdfBytes()

    const checked = await checkDeposit(depositOf(bytes), "pdf")

    expect(checked).toEqual({ ok: true, value: bytes })
  })

  it("refuses an empty deposit without reading it", async () => {
    const read = vi.fn()

    const checked = await checkDeposit({ size: 0, read }, "pdf")

    expect(checked).toEqual({ ok: false, error: { code: "file_empty" } })
    expect(read).not.toHaveBeenCalled()
  })

  it("refuses a deposit above the limit without reading it", async () => {
    const read = vi.fn()

    const checked = await checkDeposit({ size: MAX_FILE_BYTES + 1, read }, "pdf")

    expect(checked).toEqual({ ok: false, error: { code: "file_too_large" } })
    expect(read).not.toHaveBeenCalled()
  })

  it("refuses bytes that are not the announced type", async () => {
    const checked = await checkDeposit(depositOf(textBytes("simple texte")), "pdf")

    expect(checked).toEqual({ ok: false, error: { code: "file_type_mismatch" } })
  })
})
