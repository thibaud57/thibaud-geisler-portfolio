import { revalidateTag } from "next/cache"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { FIXED_ASSETS } from "@/lib/assets"
import { r2 } from "@/lib/r2"
import { objectMatch } from "@/testing/matchers"
import { prisma, resetDatabase, seedCompany, seedProject } from "@/testing/prisma"
import { coverOf, coverTarget, mockedR2Send, type Bytes } from "@/testing/upload"

import { portfolioUploads } from "./uploads"

const send = mockedR2Send()

const IMAGE_KEY: unknown = expect.stringMatching(
  /^projets\/personal\/alpha\/schema-d-architecture-[0-9a-f]{12}\.png$/,
)
const IMAGE_PATH: unknown = expect.stringMatching(/^\/api\/assets\/projets\/personal\/alpha\//)

const pngBytes = (): Bytes => new Uint8Array([1, 2, 3, 4])
const otherPngBytes = (): Bytes => new Uint8Array([4, 3, 2, 1])
const pdfBytes = (): Bytes => new Uint8Array([37, 80, 68, 70])

const imageTarget = (id: string, name: string) =>
  ({ kind: "record", entity: "project", id, slot: "image", name }) as const

let companyId: string

beforeEach(async () => {
  await resetDatabase(["ClientMeta", "Company", "Project", "ProjectTag", "Tag"])
  companyId = (await seedCompany()).id
  vi.mocked(r2.send).mockResolvedValue({} as never)
})

describe("portfolioUploads.store, project cover", () => {
  it("writes the cover under the project folder, named after its content, and attaches it", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha", type: "PERSONAL" })

    const result = await portfolioUploads.store(coverTarget(alpha.id), {
      bytes: pngBytes(),
      contentType: "image/png",
    })

    const key = await coverOf("alpha")
    expect(key).toMatch(/^projets\/personal\/alpha\/cover-[0-9a-f]{12}\.png$/)
    expect(result).toEqual({
      ok: true,
      value: { key, path: `/api/assets/${key}`, cascade: [] },
    })
    expect(r2.send).toHaveBeenCalledWith(
      objectMatch({
        input: { Bucket: "test-bucket", Key: key, ContentType: "image/png", Body: pngBytes() },
      }),
    )
    expect(revalidateTag).toHaveBeenCalledWith("projects", "max")
  })

  it("writes a client project cover in the client folder with the extension of its type", async () => {
    const beta = await seedProject(companyId, { slug: "beta", type: "CLIENT" })

    await portfolioUploads.store(coverTarget(beta.id), {
      bytes: pngBytes(),
      contentType: "image/jpeg",
    })

    expect(await coverOf("beta")).toMatch(/^projets\/client\/beta\/cover-[0-9a-f]{12}\.jpg$/)
  })

  it("lands on the same key when the same file is sent twice", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha" })
    const file = { bytes: pngBytes(), contentType: "image/png" } as const

    await portfolioUploads.store(coverTarget(alpha.id), file)
    const first = await coverOf("alpha")
    const second = await portfolioUploads.store(coverTarget(alpha.id), file)

    expect(await coverOf("alpha")).toBe(first)
    expect(second).toMatchObject({ ok: true, value: { key: first } })
    expect(vi.mocked(r2.send).mock.calls.map(([command]) => command.constructor.name)).toEqual([
      "PutObjectCommand",
      "PutObjectCommand",
    ])
  })

  it("names another key for other content, and removes the replaced cover", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha" })
    await portfolioUploads.store(coverTarget(alpha.id), {
      bytes: pngBytes(),
      contentType: "image/png",
    })
    const first = await coverOf("alpha")

    await portfolioUploads.store(coverTarget(alpha.id), {
      bytes: otherPngBytes(),
      contentType: "image/png",
    })

    expect(await coverOf("alpha")).not.toBe(first)
    expect(r2.send).toHaveBeenCalledWith(
      objectMatch({ input: { Bucket: "test-bucket", Key: first } }),
    )
  })

  it("writes nothing when the project is gone", async () => {
    const result = await portfolioUploads.store(coverTarget("missing-project"), {
      bytes: pngBytes(),
      contentType: "image/png",
    })

    expect(result).toEqual({ ok: false, error: { code: "target_gone" } })
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("deletes the object it wrote when the project disappears before the attachment", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha" })
    send.mockImplementationOnce(async () => {
      await prisma.project.delete({ where: { id: alpha.id } })
      return {}
    })

    const result = await portfolioUploads.store(coverTarget(alpha.id), {
      bytes: pngBytes(),
      contentType: "image/png",
    })

    expect(result).toEqual({ ok: false, error: { code: "target_gone" } })
    const written = send.mock.calls[0]?.[0].input.Key
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenLastCalledWith(
      objectMatch({ input: { Bucket: "test-bucket", Key: written } }),
    )
  })
})

describe("portfolioUploads.store, case study image", () => {
  it("writes the image under a normalised name and writes no column", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha", coverFilename: null })

    const result = await portfolioUploads.store(imageTarget(alpha.id, "Schéma d'architecture"), {
      bytes: pngBytes(),
      contentType: "image/png",
    })

    expect(result).toMatchObject({
      ok: true,
      value: {
        key: IMAGE_KEY,
        path: IMAGE_PATH,
        cascade: [],
      },
    })
    expect(await coverOf("alpha")).toBeNull()
    expect(revalidateTag).not.toHaveBeenCalled()
  })

  it("writes nothing when the project is gone", async () => {
    const result = await portfolioUploads.store(imageTarget("missing-project", "schema"), {
      bytes: pngBytes(),
      contentType: "image/png",
    })

    expect(result).toEqual({ ok: false, error: { code: "target_gone" } })
    expect(r2.send).not.toHaveBeenCalled()
  })
})

describe("portfolioUploads.store, fixed file", () => {
  it("replaces the object on its fixed key", async () => {
    const result = await portfolioUploads.store(
      { kind: "file", file: "cv-fr" },
      { bytes: pdfBytes(), contentType: "application/pdf" },
    )

    expect(result).toEqual({
      ok: true,
      value: {
        key: FIXED_ASSETS["cv-fr"],
        path: `/api/assets/${FIXED_ASSETS["cv-fr"]}`,
        cascade: [],
      },
    })
    expect(r2.send).toHaveBeenCalledWith(
      objectMatch({
        input: {
          Bucket: "test-bucket",
          Key: FIXED_ASSETS["cv-fr"],
          ContentType: "application/pdf",
          Body: pdfBytes(),
        },
      }),
    )
  })
})

describe("portfolioUploads targets", () => {
  it("imposes on each fixed file the type of its extension", () => {
    expect(portfolioUploads.files).toEqual({
      "cv-fr": "application/pdf",
      "cv-en": "application/pdf",
      portrait: "image/jpeg",
      "logo-light": "image/png",
      "logo-dark": "image/png",
      "favicon-light": "image/png",
      "favicon-dark": "image/png",
    })
  })
})

describe("portfolioUploads.check", () => {
  it("accepts an existing project and refuses an unknown one", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha" })

    const known = await portfolioUploads.check(coverTarget(alpha.id), "image/png")
    const unknown = await portfolioUploads.check(coverTarget("missing-project"), "image/png")

    expect(known).toBeNull()
    expect(unknown).toContain("portfolio_search")
  })

  it("requires a name for a case study image", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha" })

    const message = await portfolioUploads.check(
      { kind: "record", entity: "project", id: alpha.id, slot: "image" },
      "image/png",
    )

    expect(message).toContain("name")
  })

  it("refuses a name that leaves nothing once normalised", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha" })

    const message = await portfolioUploads.check(imageTarget(alpha.id, "***"), "image/png")

    expect(message).toContain("name")
  })

  it("refuses a name on the cover", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha" })

    const message = await portfolioUploads.check(
      { kind: "record", entity: "project", id: alpha.id, slot: "cover", name: "x" },
      "image/png",
    )

    expect(message).toContain("name")
  })

  it.each(["constructor", "__proto__"])("refuses the inherited name %s as a file", async (file) => {
    const message = await portfolioUploads.check({ kind: "file", file }, "application/pdf")

    expect(message).toContain("cv-fr")
  })

  it("refuses an entity other than project", async () => {
    const message = await portfolioUploads.check(
      { kind: "record", entity: "tag", id: "tag-1", slot: "cover" },
      "image/png",
    )

    expect(message).toContain("project")
  })
})
