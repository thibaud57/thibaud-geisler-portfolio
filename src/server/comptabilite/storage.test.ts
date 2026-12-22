import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { fail, ok } from "@/server/result"
import { pdfBytes } from "@/testing/files"
import { deletedKeys, imageOf, uploadedKeys } from "@/testing/upload"

import { withStoredInvoiceFile } from "./storage"

const INVOICE_KEY = /^freelance\/comptabilite\/factures\/[0-9a-f-]+\.pdf$/

describe("withStoredInvoiceFile", () => {
  it("accepts a PDF and writes it under the accounting folder", async () => {
    const file = new File([pdfBytes()], "f.pdf")

    await withStoredInvoiceFile(file, (stored) => Promise.resolve(ok(stored)))

    expect(uploadedKeys()).toEqual([expect.stringMatching(INVOICE_KEY)])
    expect(deletedKeys()).toEqual([])
  })

  it.each([
    [
      "a png image",
      async () => new File([await imageOf("png")], "facture.png"),
      "file_type_not_allowed",
    ],
    ["an empty file", () => new File([], "facture.pdf"), "file_empty"],
    [
      "a file over the size cap",
      () => new File([new Uint8Array(MAX_FILE_BYTES + 1)], "facture.pdf"),
      "file_too_large",
    ],
    [
      "image bytes named as a pdf",
      async () => new File([await imageOf("png")], "facture.pdf"),
      "file_type_mismatch",
    ],
  ] as const)("refuses %s without writing anything", async (_label, build, code) => {
    const file = await build()

    const result = await withStoredInvoiceFile(file, (stored) => Promise.resolve(ok(stored)))

    expect(result).toEqual({ ok: false, error: { code } })
    expect(uploadedKeys()).toEqual([])
  })

  it("removes the stored object when the write fails", async () => {
    const file = new File([pdfBytes()], "f.pdf")

    await withStoredInvoiceFile(file, () => Promise.resolve(fail({ code: "not_found" })))

    expect(deletedKeys()).toEqual(uploadedKeys())
    expect(deletedKeys()).toEqual([expect.stringMatching(INVOICE_KEY)])
  })
})
