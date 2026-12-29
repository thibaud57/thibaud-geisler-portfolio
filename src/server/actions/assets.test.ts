import { HeadObjectCommand, NotFound, PutObjectCommand } from "@aws-sdk/client-s3"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: { findMany: vi.fn(() => []) },
    company: { findMany: vi.fn(() => []) },
    contractDocument: { findMany: vi.fn(() => []) },
    activityReportDocument: { findMany: vi.fn(() => []) },
    invoice: { findMany: vi.fn(() => []) },
    urssafDeclaration: { findMany: vi.fn(() => []) },
    vatDeclaration: { findMany: vi.fn(() => []) },
    purchase: { findMany: vi.fn(() => []) },
    loanDocument: { findMany: vi.fn(() => []) },
    placementStatement: { findMany: vi.fn(() => []) },
  },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  activityReportDocumentRow,
  contractDocumentRow,
  invoiceRow,
  urssafDeclarationRow,
} from "@/testing/assets"
import { pdfBytes, svgBytes } from "@/testing/files"
import { objectMatch } from "@/testing/matchers"
import { imageOf } from "@/testing/upload"
import { prisma } from "@/lib/prisma"
import { adminR2, r2 } from "@/lib/r2"
import { deleteAsset, uploadAsset } from "./assets"
import { initialAssetFormState } from "./assets.types"

// Sans taille, les octets réels du format que le nom annonce ; avec une taille, des octets nuls : seuls les contrôles de taille les lisent.
async function buildUpload(
  overrides: Record<string, string> = {},
  fileBytes?: number,
): Promise<FormData> {
  const data = new FormData()
  const base = { folder: "projets/client", slug: "acme", filename: "cover.webp" }
  const fields = { ...base, ...overrides }
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value)
  }
  const bytes = await imageOf(fields.filename.toLowerCase().endsWith(".png") ? "png" : "webp")
  data.set(
    "file",
    new File([fileBytes === undefined ? bytes : new Uint8Array(fileBytes)], fields.filename),
  )
  return data
}

// Par défaut la clé visée est absente : HeadObject lève NotFound, le reste réussit.
function sendWithAbsentKey(command: unknown): Promise<never> {
  return command instanceof HeadObjectCommand
    ? Promise.reject(new NotFound({ message: "Not Found", $metadata: {} }))
    : Promise.resolve({} as never)
}

function putCommands(client: typeof r2): unknown[] {
  return vi
    .mocked(client.send)
    .mock.calls.map(([command]) => command)
    .filter((command) => command instanceof PutObjectCommand)
}

describe("uploadAsset", () => {
  beforeEach(() => {
    vi.mocked(r2.send).mockImplementation(sendWithAbsentKey as never)
    vi.mocked(adminR2.send).mockImplementation(sendWithAbsentKey as never)
  })

  it("rejects an extension outside the allow-list without calling R2", async () => {
    const state = await uploadAsset(
      initialAssetFormState,
      await buildUpload({ filename: "virus.exe" }),
    )

    expect(state.errors.filename).toBeDefined()
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("rejects a filename containing spaces", async () => {
    const state = await uploadAsset(
      initialAssetFormState,
      await buildUpload({ filename: "ma capture.png" }),
    )

    expect(state.errors.filename).toBeDefined()
  })

  it("normalizes the filename to lowercase", async () => {
    await uploadAsset(initialAssetFormState, await buildUpload({ filename: "COVER.WEBP" }))

    expect(r2.send).toHaveBeenCalledWith(
      objectMatch({ input: objectMatch({ Key: "projets/client/acme/cover.webp" }) }),
    )
  })

  it("rejects a destination folder outside the allow-list", async () => {
    const state = await uploadAsset(
      initialAssetFormState,
      await buildUpload({ folder: "etc/passwd" }),
    )

    expect(state.errors.folder).toBeDefined()
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("accepts an upload into branding without a sub-folder", async () => {
    const data = new FormData()
    data.set("folder", "branding")
    data.set("filename", "logo-horizontal-light.png")
    data.set("file", new File([await imageOf("png")], "logo.png"))

    await uploadAsset(initialAssetFormState, data)

    expect(r2.send).toHaveBeenCalledWith(
      objectMatch({ input: objectMatch({ Key: "branding/logo-horizontal-light.png" }) }),
    )
  })

  it("rejects a sub-folder on a folder that does not expect one", async () => {
    const state = await uploadAsset(
      initialAssetFormState,
      await buildUpload({ folder: "branding", slug: "quelque-chose" }),
    )

    expect(state.errors.slug).toBeDefined()
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("rejects an upload missing the sub-folder on a folder that expects one", async () => {
    const data = new FormData()
    data.set("folder", "projets/client")
    data.set("filename", "cover.webp")
    data.set("file", new File([new Uint8Array(1024)], "cover.webp"))

    const state = await uploadAsset(initialAssetFormState, data)

    expect(state.errors.slug).toBeDefined()
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("rejects a file exceeding the maximum size", async () => {
    const state = await uploadAsset(
      initialAssetFormState,
      await buildUpload({}, MAX_FILE_BYTES + 1),
    )

    expect(state.message).toBe("file_too_large")
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("rejects an empty file", async () => {
    const state = await uploadAsset(initialAssetFormState, await buildUpload({}, 0))

    expect(state.message).toBe("file_empty")
    expect(r2.send).not.toHaveBeenCalled()
  })

  it.each([
    ["a PDF named like a webp", pdfBytes(), "application/pdf"],
    ["a PDF named like a webp that the browser calls a webp", pdfBytes(), "image/webp"],
    ["plain text", new TextEncoder().encode("texte"), ""],
  ])("rejects %s without writing to R2", async (_label, bytes, type) => {
    const data = new FormData()
    data.set("folder", "projets/client")
    data.set("slug", "acme")
    data.set("filename", "cover.webp")
    data.set("file", new File([bytes], "cover.webp", { type }))

    const state = await uploadAsset(initialAssetFormState, data)

    expect(state.message).toBe("file_type_mismatch")
    expect(putCommands(r2)).toEqual([])
  })

  it("rejects an SVG, which would run its script once served inline", async () => {
    const data = new FormData()
    data.set("folder", "branding")
    data.set("filename", "logo.svg")
    data.set("file", new File([svgBytes()], "logo.svg", { type: "image/svg+xml" }))

    const state = await uploadAsset(initialAssetFormState, data)

    expect(state.errors.filename).toBeDefined()
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("accepts a file with an empty MIME type", async () => {
    const data = new FormData()
    data.set("folder", "projets/client")
    data.set("slug", "acme")
    data.set("filename", "cover.webp")
    data.set("file", new File([await imageOf("webp")], "cover.webp", { type: "" }))

    const state = await uploadAsset(initialAssetFormState, data)

    expect(state.ok).toBe(true)
    expect(r2.send).toHaveBeenCalled()
  })

  it("builds the key from the folder, the slug and the filename", async () => {
    await uploadAsset(
      initialAssetFormState,
      await buildUpload({ slug: "projet-exemple", filename: "cover-2.webp" }),
    )

    expect(r2.send).toHaveBeenCalledWith(
      objectMatch({ input: objectMatch({ Key: "projets/client/projet-exemple/cover-2.webp" }) }),
    )
  })

  it("writes a company logo to portfolio-admin, not portfolio-assets", async () => {
    await uploadAsset(
      initialAssetFormState,
      await buildUpload({
        folder: "freelance/crm/entreprises",
        slug: "acme",
        filename: "logo.png",
      }),
    )

    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({
        input: objectMatch({
          Bucket: "test-admin-bucket",
          Key: "freelance/crm/entreprises/acme/logo.png",
        }),
      }),
    )
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("answers file_exists before proving the bytes of the file", async () => {
    vi.mocked(r2.send).mockResolvedValue({} as never)
    const data = await buildUpload()
    data.set("file", new File([pdfBytes()], "cover.webp"))

    const state = await uploadAsset(initialAssetFormState, data)

    expect(state.message).toBe("file_exists")
  })

  it("refuses to overwrite an existing project key without writing", async () => {
    vi.mocked(r2.send).mockResolvedValue({} as never)

    const state = await uploadAsset(initialAssetFormState, await buildUpload())

    expect(state).toEqual({ ok: false, errors: {}, message: "file_exists" })
    expect(r2.send).toHaveBeenCalledWith(
      objectMatch({
        input: { Bucket: "test-bucket", Key: "projets/client/acme/cover.webp" },
      }),
    )
    expect(putCommands(r2)).toHaveLength(0)
  })

  it("overwrites an existing company logo, served without the one-year cache", async () => {
    vi.mocked(adminR2.send).mockResolvedValue({} as never)

    const state = await uploadAsset(
      initialAssetFormState,
      await buildUpload({
        folder: "freelance/crm/entreprises",
        slug: "acme",
        filename: "logo.png",
      }),
    )

    expect(state.ok).toBe(true)
    expect(putCommands(adminR2)).toHaveLength(1)
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("writes a project key that does not exist yet", async () => {
    const state = await uploadAsset(initialAssetFormState, await buildUpload())

    expect(state.ok).toBe(true)
    expect(putCommands(r2)).toHaveLength(1)
  })

  it("overwrites an existing fixed key", async () => {
    vi.mocked(r2.send).mockResolvedValue({} as never)
    const data = new FormData()
    data.set("folder", "documents/cv")
    data.set("filename", "cv-acme-fr.pdf")
    data.set("file", new File([pdfBytes()], "cv.pdf"))

    const state = await uploadAsset(initialAssetFormState, data)

    expect(state.ok).toBe(true)
    expect(putCommands(r2)).toHaveLength(1)
  })

  it("reports an unknown error without writing when the existence check fails", async () => {
    vi.mocked(r2.send).mockRejectedValue(new Error("network down"))

    const state = await uploadAsset(initialAssetFormState, await buildUpload())

    expect(state).toEqual({ ok: false, errors: {}, message: "unknown_error" })
    expect(putCommands(r2)).toHaveLength(0)
  })

  it("rejects a call without a session, before any validation", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

    await expect(uploadAsset(initialAssetFormState, await buildUpload())).rejects.toThrow()

    expect(r2.send).not.toHaveBeenCalled()
  })
})

const projectRecord = (overrides: Record<string, string | null> = {}) => ({
  titleFr: "Projet exemple",
  coverFilename: null,
  caseStudyMarkdownFr: null,
  caseStudyMarkdownEn: null,
  ...overrides,
})

describe("deleteAsset", () => {
  beforeEach(() => {
    vi.mocked(r2.send).mockResolvedValue({} as never)
    vi.mocked(adminR2.send).mockResolvedValue({} as never)
    vi.mocked(prisma.project.findMany).mockResolvedValue([] as never)
    vi.mocked(prisma.company.findMany).mockResolvedValue([] as never)
    vi.mocked(prisma.contractDocument.findMany).mockResolvedValue([])
    vi.mocked(prisma.activityReportDocument.findMany).mockResolvedValue([])
  })

  it("deletes an unreferenced asset", async () => {
    const state = await deleteAsset("projets/client/acme/cover.webp")

    expect(state.ok).toBe(true)
    expect(r2.send).toHaveBeenCalled()
  })

  it("deletes a company logo via adminR2, on portfolio-admin", async () => {
    const state = await deleteAsset("freelance/crm/entreprises/acme/logo.png")

    expect(state.ok).toBe(true)
    expect(adminR2.send).toHaveBeenCalledWith(
      objectMatch({ input: objectMatch({ Bucket: "test-admin-bucket" }) }),
    )
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("rejects the deletion and names the project using the cover", async () => {
    vi.mocked(prisma.project.findMany).mockResolvedValue([
      projectRecord({ coverFilename: "projets/client/projet-exemple/cover.webp" }),
    ] as never)

    const state = await deleteAsset("projets/client/projet-exemple/cover.webp")

    expect(state).toEqual(
      objectMatch({
        ok: false,
        message: "asset_in_use",
        usedBy: ["Projet exemple"],
      }),
    )
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("rejects the deletion and names the project citing the asset in its case study markdown", async () => {
    vi.mocked(prisma.project.findMany).mockResolvedValue([
      projectRecord({
        caseStudyMarkdownEn: "![shot](projets/client/projet-exemple/screenshot-1.webp)",
      }),
    ] as never)

    const state = await deleteAsset("projets/client/projet-exemple/screenshot-1.webp")

    expect(state).toEqual(objectMatch({ message: "asset_in_use", usedBy: ["Projet exemple"] }))
  })

  it("rejects the deletion and names the company using the logo", async () => {
    vi.mocked(prisma.company.findMany).mockResolvedValue([
      { name: "Acme", logoFilename: "freelance/crm/entreprises/acme/logo.png" },
    ] as never)

    const state = await deleteAsset("freelance/crm/entreprises/acme/logo.png")

    expect(state).toEqual(objectMatch({ message: "asset_in_use", usedBy: ["Acme"] }))
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it.each([
    ["a contract document", "freelance/missions/pieces/0192f3a0-aaaa-7000-8000-000000000001.pdf"],
    [
      "an activity report document",
      "freelance/missions/cra/report-1/0192f3a0-bbbb-7000-8000-000000000002.png",
    ],
  ])("refuses deleting a key used by a mission document (%s)", async (label, key) => {
    vi.mocked(prisma.contractDocument.findMany).mockResolvedValue(
      label === "a contract document" ? ([contractDocumentRow(key)] as never) : [],
    )
    vi.mocked(prisma.activityReportDocument.findMany).mockResolvedValue(
      label === "a contract document" ? [] : ([activityReportDocumentRow(key)] as never),
    )

    const state = await deleteAsset(key)

    expect(state).toEqual(objectMatch({ ok: false, message: "asset_in_use" }))
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("refuses deleting a key referenced by an invoice", async () => {
    const key = "freelance/comptabilite/factures/0192f3a0-dddd-7000-8000-000000000004.pdf"
    vi.mocked(prisma.invoice.findMany).mockResolvedValue([invoiceRow(key)] as never)

    const state = await deleteAsset(key)

    expect(state).toEqual(
      objectMatch({ ok: false, message: "asset_in_use", usedBy: ["Facture F202701-1 · Acme"] }),
    )
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("refuses deleting a key referenced by a declaration", async () => {
    const key = "freelance/comptabilite/declarations/0192f3a0-eeee-7000-8000-000000000005.pdf"
    vi.mocked(prisma.urssafDeclaration.findMany).mockResolvedValue([
      urssafDeclarationRow(key),
    ] as never)

    const state = await deleteAsset(key)

    expect(state).toEqual(
      objectMatch({
        ok: false,
        message: "asset_in_use",
        usedBy: ["Déclaration URSSAF février 2027"],
      }),
    )
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it.each([
    ["a traversal segment", "projets/../secrets/cover.webp"],
    ["an unknown extension", "projets/client/acme/cover.exe"],
    ["an empty segment", "projets//acme/cover.webp"],
  ])("rejects the deletion of a key with %s without calling R2 or Prisma", async (_case, key) => {
    const state = await deleteAsset(key)

    expect(state).toEqual({ ok: false, message: "invalid_path" })
    expect(prisma.project.findMany).not.toHaveBeenCalled()
    expect(r2.send).not.toHaveBeenCalled()
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it.each([
    ["branding", "branding/logo-horizontal-light.png"],
    ["documents/cv", "documents/cv/cv-thibaud-geisler-fr.pdf"],
  ])("rejects the deletion of a %s key without calling R2 or Prisma", async (_folder, key) => {
    const state = await deleteAsset(key)

    expect(state).toEqual({ ok: false, message: "asset_hardcoded" })
    expect(prisma.project.findMany).not.toHaveBeenCalled()
    expect(prisma.company.findMany).not.toHaveBeenCalled()
    expect(r2.send).not.toHaveBeenCalled()
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("rejects a call without a session, before any database query", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

    await expect(deleteAsset("projets/client/acme/cover.webp")).rejects.toThrow()

    expect(prisma.project.findMany).not.toHaveBeenCalled()
    expect(prisma.company.findMany).not.toHaveBeenCalled()
    expect(r2.send).not.toHaveBeenCalled()
  })
})
