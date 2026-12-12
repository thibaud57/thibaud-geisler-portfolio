import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { adminR2 } from "@/lib/r2"
import { objectMatch } from "@/testing/matchers"
import { prisma, resetDatabase, seedCompany } from "@/testing/prisma"
import { imageOf, logoOf, logoTarget, mockedAdminR2Send } from "@/testing/upload"

import { crmUploads } from "./uploads"

const send = mockedAdminR2Send()

const store = async (id: string, size = 64) =>
  crmUploads.store(logoTarget(id), { bytes: await imageOf("png", size), contentType: "image/png" })

let companyId: string

beforeEach(async () => {
  await resetDatabase(["Company"])
  companyId = (await seedCompany()).id
  vi.mocked(adminR2.send).mockResolvedValue({} as never)
})

describe("crmUploads targets", () => {
  it("takes the logo of a company as an image and no fixed file", () => {
    expect(crmUploads.entities).toEqual(["company"])
    expect(crmUploads.slots).toEqual({ logo: ["image/png", "image/jpeg", "image/webp"] })
    expect(crmUploads.files).toEqual({})
  })
})

describe("crmUploads.store", () => {
  it("lands on the same key and keeps the logo when the same file is sent twice", async () => {
    await store(companyId)
    const first = await logoOf("acme")

    const second = await store(companyId)

    expect(await logoOf("acme")).toBe(first)
    expect(second).toEqual({ ok: true, value: { key: first, path: null, cascade: [] } })
    expect(send.mock.calls.map(([command]) => command.constructor.name)).toEqual([
      "PutObjectCommand",
      "PutObjectCommand",
    ])
  })

  it("writes nothing when the company is gone", async () => {
    await prisma.company.delete({ where: { id: companyId } })

    const result = await store(companyId)

    expect(result).toEqual({ ok: false, error: { code: "target_gone" } })
    expect(send).not.toHaveBeenCalled()
  })

  it("deletes the object it wrote when the company disappears before the attachment", async () => {
    send.mockImplementationOnce(async () => {
      await prisma.company.delete({ where: { id: companyId } })
      return {}
    })

    const result = await store(companyId)

    expect(result).toEqual({ ok: false, error: { code: "target_gone" } })
    const written = send.mock.calls[0]?.[0].input.Key
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenLastCalledWith(
      objectMatch({ input: { Bucket: "test-admin-bucket", Key: written } }),
    )
  })

  it("rejects an image below the minimal size with the size it needs", async () => {
    const result = await store(companyId, 16)

    expect(result).toEqual({
      ok: false,
      error: { code: "file_rejected", reason: expect.stringContaining("32 px") as unknown },
    })
    expect(send).not.toHaveBeenCalled()
  })
})

describe("crmUploads.check", () => {
  it("accepts an existing company and refuses an unknown one", async () => {
    const known = await crmUploads.check(logoTarget(companyId), "image/png")
    const unknown = await crmUploads.check(logoTarget("missing-company"), "image/png")

    expect(known).toBeNull()
    expect(unknown).toContain("crm_search")
  })

  it("refuses a fixed file, the CRM having none", async () => {
    const message = await crmUploads.check({ kind: "file", file: "cv-fr" }, "application/pdf")

    expect(message).toContain("fixed file")
  })
})
