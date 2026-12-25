import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
const { log } = vi.hoisted(() => ({ log: { error: vi.fn(), debug: vi.fn() } }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))
vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { encryptPrivateFile } from "@/server/assets/private-files"
import { flipped, icoBytes, pdfBytes } from "@/testing/files"
import { objectMatch } from "@/testing/matchers"
import { fakeBucket } from "@/testing/r2"
import { mockedAdminR2Send } from "@/testing/upload"

import { GET } from "./route"

const PDF_KEY = "freelance/comptabilite/factures/a.pdf"

let admin = fakeBucket()

const callRoute = (key: string) =>
  GET(new Request(`http://localhost/admin/api/assets/${key}`), {
    params: Promise.resolve({ path: key.split("/") }),
  })

const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer())

const store = (key: string, body: Uint8Array) => admin.objects.set(key, { body })

beforeEach(() => {
  admin = fakeBucket()
  mockedAdminR2Send().mockImplementation(admin.send)
})

describe("GET /admin/api/assets/[...path]", () => {
  it("serves the decrypted PDF", async () => {
    store(PDF_KEY, encryptPrivateFile(PDF_KEY, pdfBytes()))

    const response = await callRoute(PDF_KEY)

    expect(response.status).toBe(200)
    expect(await bytesOf(response)).toEqual(pdfBytes())
    expect(response.headers.get("Content-Type")).toBe("application/pdf")
    expect(response.headers.get("Content-Length")).toBe(String(pdfBytes().byteLength))
    expect(response.headers.has("ETag")).toBe(false)
    expect(response.headers.get("Cache-Control")).toBe("no-cache, no-store, must-revalidate")
  })

  it("serves an encrypted capture as an image", async () => {
    const key = "freelance/missions/cra/acme/capture.png"
    store(key, encryptPrivateFile(key, icoBytes()))

    const response = await callRoute(key)

    expect(response.headers.get("Content-Type")).toBe("image/png")
    expect(await bytesOf(response)).toEqual(icoBytes())
  })

  it("serves a company logo as it is", async () => {
    const key = "freelance/crm/entreprises/acme/logo.png"
    store(key, icoBytes())

    const response = await callRoute(key)

    expect(response.status).toBe(200)
    expect(await bytesOf(response)).toEqual(icoBytes())
  })

  it("answers 404 for a missing file", async () => {
    const response = await callRoute(PDF_KEY)

    expect(response.status).toBe(404)
  })

  it.each([
    [
      "a file with a changed byte",
      () => flipped(encryptPrivateFile(PDF_KEY, pdfBytes()), 20),
      "unreadable",
    ],
    ["a PDF in clear", pdfBytes, "not_encrypted"],
  ])("rejects %s without serving it", async (_case, stored, reason) => {
    store(PDF_KEY, stored())

    const response = callRoute(PDF_KEY)

    await expect(response).rejects.toMatchObject({ name: "PrivateFileError" })
    expect(log.error).toHaveBeenCalledWith(
      objectMatch({ event: "asset:serve_failed", err: objectMatch({ reason }) }),
    )
  })
})
