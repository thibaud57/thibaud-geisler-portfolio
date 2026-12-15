import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { adminR2 } from "@/lib/r2"
import { ooxmlOf, pdfBytes, svgBytes, textBytes } from "@/testing/files"
import { objectMatch } from "@/testing/matchers"
import { type Bytes, imageOf } from "@/testing/upload"

import { checkDeliverableFile, checkMissionFile, putMissionFile } from "./storage"

function fileOf(name: string, bytes: Bytes = new Uint8Array(1024), type = ""): File {
  return new File([bytes], name, { type })
}

describe("checkMissionFile", () => {
  it.each([
    ["a spreadsheet", () => fileOf("budget.xlsx"), "file_type_not_allowed"],
    ["an svg", () => fileOf("logo.svg", svgBytes()), "file_type_not_allowed"],
    ["a gif", () => fileOf("capture.gif"), "file_type_not_allowed"],
    [
      "a file over the size cap",
      () => fileOf("contrat.pdf", new Uint8Array(MAX_FILE_BYTES + 1)),
      "file_too_large",
    ],
    ["an empty file", () => fileOf("contrat.pdf", new Uint8Array(0)), "file_empty"],
    [
      "a pdf renamed to png, whatever the browser announces",
      () => fileOf("contrat.png", pdfBytes(), "image/png"),
      "file_type_mismatch",
    ],
    [
      "a png renamed to pdf",
      async () => fileOf("capture.pdf", await imageOf("png"), "application/pdf"),
      "file_type_mismatch",
    ],
  ] as const)("refuses %s", async (_label, build, code) => {
    const file = await build()

    const result = await checkMissionFile(file)

    expect(result).toEqual({ ok: false, error: { code } })
  })

  it("accepts a png capture with an empty browser type and returns its bytes", async () => {
    const png = await imageOf("png")

    const result = await checkMissionFile(fileOf("capture.PNG", png))

    expect(result).toEqual({
      ok: true,
      value: { extension: "png", contentType: "image/png", bytes: png },
    })
  })
})

describe("checkDeliverableFile", () => {
  it.each([
    ["a zip", () => fileOf("archive.zip"), "file_type_not_allowed"],
    ["an executable", () => fileOf("setup.exe"), "file_type_not_allowed"],
    ["a gif", () => fileOf("animation.gif"), "file_type_not_allowed"],
    [
      "a file over 32 MiB",
      () => fileOf("plan.pptx", new Uint8Array(MAX_FILE_BYTES + 1)),
      "file_too_large",
    ],
    ["an empty file", () => fileOf("plan.pptx", new Uint8Array(0)), "file_empty"],
    [
      "a docx whose bytes are plain text",
      () => fileOf("note.docx", textBytes("simple texte")),
      "file_type_mismatch",
    ],
    [
      "a xlsx opened as a docx",
      () => fileOf("tableau.docx", ooxmlOf("xlsx")),
      "file_type_mismatch",
    ],
    [
      "a csv holding a NUL byte",
      () => fileOf("export.csv", new Uint8Array([97, 0])),
      "file_type_mismatch",
    ],
  ] as const)("refuses %s", async (_label, build, code) => {
    const result = await checkDeliverableFile(build())

    expect(result).toEqual({ ok: false, error: { code } })
  })

  it.each([
    [
      "Plan.PPTX",
      ooxmlOf("pptx"),
      "pptx",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
    ["notes.md", textBytes("# Notes\n"), "md", "text/markdown"],
    ["export.csv", textBytes(), "csv", "text/csv"],
  ] as const)(
    "accepts %s and types it from its proven bytes",
    async (name, bytes, extension, contentType) => {
      const result = await checkDeliverableFile(fileOf(name, bytes, "application/octet-stream"))

      expect(result).toEqual({ ok: true, value: { extension, contentType, bytes } })
    },
  )
})

describe("putMissionFile", () => {
  it("puts the bytes on the admin bucket under their key", async () => {
    const key = "freelance/missions/pieces/0b9e6f2a.pdf"

    await putMissionFile(key, pdfBytes(), "application/pdf")

    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({
        input: objectMatch({
          Bucket: "test-admin-bucket",
          Key: key,
          ContentType: "application/pdf",
          ContentLength: pdfBytes().byteLength,
        }),
      }),
    )
  })

  it("refuses a key outside the mission folder", async () => {
    const put = putMissionFile(
      "freelance/crm/entreprises/acme/logo.png",
      new Uint8Array(8),
      "image/png",
    )

    await expect(put).rejects.toThrow()
    expect(adminR2.send).not.toHaveBeenCalled()
  })
})
