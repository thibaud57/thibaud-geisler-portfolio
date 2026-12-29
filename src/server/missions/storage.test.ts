import type { PutObjectCommand } from "@aws-sdk/client-s3"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { MISSION_FOLDER } from "@/lib/asset-keys"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { adminR2 } from "@/lib/r2"
import { decryptPrivateFile } from "@/server/assets/private-files"
import { pdfBytes, svgBytes } from "@/testing/files"
import { objectMatch } from "@/testing/matchers"
import { type Bytes, imageOf } from "@/testing/upload"

import { checkMissionFile, putMissionFile } from "./storage"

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

    expect(result).toEqual({ ok: true, value: { extension: "png", bytes: png } })
  })
})

describe("putMissionFile", () => {
  it("puts the bytes encrypted on the admin bucket under their key", async () => {
    const key = "freelance/missions/pieces/0b9e6f2a.pdf"

    await putMissionFile(key, pdfBytes(), "application/pdf", MISSION_FOLDER)

    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({
        input: objectMatch({
          Bucket: "test-admin-bucket",
          Key: key,
        }),
      }),
    )
    const command = vi.mocked(adminR2.send).mock.calls[0]?.[0] as PutObjectCommand
    expect(decryptPrivateFile(key, command.input.Body as Uint8Array)).toEqual(pdfBytes())
  })

  it("refuses a key outside the mission folder", async () => {
    const put = putMissionFile(
      "freelance/crm/entreprises/acme/logo.png",
      new Uint8Array(8),
      "image/png",
      MISSION_FOLDER,
    )

    await expect(put).rejects.toThrow()
    expect(adminR2.send).not.toHaveBeenCalled()
  })
})
