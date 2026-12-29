import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { icoBytes, pdfBytes } from "@/testing/files"
import { fakeBucket } from "@/testing/r2"
import { mockedAdminR2Send, mockedR2Send } from "@/testing/upload"

import { putAsset, readAssetBytes } from "./buckets"
import { decryptPrivateFile, isEncryptedPrivateFile } from "./private-files"

let admin = fakeBucket()
let site = fakeBucket()

beforeEach(() => {
  admin = fakeBucket()
  site = fakeBucket()
  mockedAdminR2Send().mockImplementation(admin.send)
  mockedR2Send().mockImplementation(site.send)
})

describe("putAsset", () => {
  it.each([
    "freelance/comptabilite/factures/a.pdf",
    "freelance/comptabilite/achats/a.pdf",
    "freelance/missions/pieces/a.pdf",
    "freelance/dossier-futur/a.pdf",
  ])("stores %s encrypted", async (key) => {
    await putAsset(key, pdfBytes(), "application/pdf")

    const stored = admin.objects.get(key)
    const body = stored?.body ?? new Uint8Array()
    expect(stored?.contentType).toBe("application/octet-stream")
    expect(isEncryptedPrivateFile(body)).toBe(true)
    expect(decryptPrivateFile(key, body)).toEqual(pdfBytes())
  })

  it("stores a company logo and a site asset as they are", async () => {
    const logoKey = "freelance/crm/entreprises/acme/logo.png"
    const siteKey = "branding/logo.png"

    await putAsset(logoKey, icoBytes(), "image/png")
    await putAsset(siteKey, icoBytes(), "image/png")

    const asIs = { body: icoBytes(), contentType: "image/png" }
    expect(admin.objects.get(logoKey)).toEqual(asIs)
    expect(site.objects.get(siteKey)).toEqual(asIs)
  })
})

describe("readAssetBytes", () => {
  it("reads back the original of an encrypted file", async () => {
    const key = "freelance/missions/pieces/a.pdf"
    await putAsset(key, pdfBytes(), "application/pdf")

    const bytes = await readAssetBytes(key)

    expect(bytes).toEqual(pdfBytes())
  })
})
