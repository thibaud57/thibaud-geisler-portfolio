import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { MAX_ASSET_BYTES } from "@/lib/asset-keys"
import { adminR2 } from "@/lib/r2"
import { objectMatch } from "@/testing/matchers"

import { checkMissionFile, putMissionFile } from "./storage"

function buildFile(name: string, size = 1024, type = ""): File {
  return new File([new Uint8Array(size)], name, { type })
}

describe("checkMissionFile", () => {
  it.each([
    ["a spreadsheet", buildFile("budget.xlsx"), "file_type_not_allowed"],
    ["an svg", buildFile("logo.svg"), "file_type_not_allowed"],
    ["a file over the size cap", buildFile("contrat.pdf", MAX_ASSET_BYTES + 1), "file_too_large"],
    ["an empty file", buildFile("contrat.pdf", 0), "file_empty"],
    ["a pdf announced as a png", buildFile("contrat.pdf", 1024, "image/png"), "file_type_mismatch"],
  ] as const)("refuses %s", (_label, file, code) => {
    const result = checkMissionFile(file)

    expect(result).toEqual({ ok: false, error: { code } })
  })

  it("accepts a png capture with an empty browser type", () => {
    const result = checkMissionFile(buildFile("capture.PNG"))

    expect(result).toEqual({ ok: true, value: { extension: "png", contentType: "image/png" } })
  })
})

describe("putMissionFile", () => {
  it("puts the file on the admin bucket under its key", async () => {
    const key = "freelance/missions/pieces/0b9e6f2a.pdf"

    await putMissionFile(key, buildFile("contrat.pdf"), "application/pdf")

    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({
        input: objectMatch({
          Bucket: "test-admin-bucket",
          Key: key,
          ContentType: "application/pdf",
          ContentLength: 1024,
        }),
      }),
    )
  })

  it("refuses a key outside the mission folder", async () => {
    const put = putMissionFile(
      "freelance/crm/entreprises/acme/logo.png",
      buildFile("logo.png"),
      "image/png",
    )

    await expect(put).rejects.toThrow()
    expect(adminR2.send).not.toHaveBeenCalled()
  })
})
