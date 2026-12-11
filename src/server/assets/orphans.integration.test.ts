import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))
vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { adminR2, r2 } from "@/lib/r2"
import { objectMatch } from "@/testing/matchers"
import { companyIdOf, resetDatabase, seedCompany, seedProject } from "@/testing/prisma"

import { assetKeysOf, discardOrphanAssets } from "./orphans"

beforeEach(async () => {
  await resetDatabase(["ClientMeta", "Company", "Project", "ProjectTag", "Tag"])
  vi.mocked(r2.send).mockResolvedValue({} as never)
  vi.mocked(adminR2.send).mockResolvedValue({} as never)
})

describe("assetKeysOf", () => {
  it("lists the cover and the project keys cited in both case studies without duplicates", () => {
    const keys = assetKeysOf({
      coverFilename: "projets/client/acme/cover.webp",
      caseStudyMarkdownFr:
        "![a](/api/assets/projets/client/acme/shot-1.webp). Voir projets/client/acme/cover.webp",
      caseStudyMarkdownEn:
        "![a](/api/assets/projets/client/acme/shot-1.webp) ![b](/api/assets/projets/personal/demo/shot-2.png) branding/logo.png",
    })

    expect(keys).toEqual([
      "projets/client/acme/cover.webp",
      "projets/client/acme/shot-1.webp",
      "projets/personal/demo/shot-2.png",
    ])
  })

  it("returns nothing for a project without cover nor case study", () => {
    const keys = assetKeysOf({
      coverFilename: null,
      caseStudyMarkdownFr: null,
      caseStudyMarkdownEn: null,
    })

    expect(keys).toEqual([])
  })
})

describe("discardOrphanAssets", () => {
  it("keeps a key a company logo still references, on the admin bucket", async () => {
    const logo = "freelance/crm/entreprises/acme/logo.png"
    const orphan = "freelance/crm/entreprises/globex/logo.png"
    await seedCompany({ slug: "globex", name: "Globex", logoFilename: logo })

    const removed = await discardOrphanAssets([logo, orphan])

    expect(removed).toEqual([orphan])
    expect(adminR2.send).toHaveBeenCalledExactlyOnceWith(
      objectMatch({ input: { Bucket: "test-admin-bucket", Key: orphan } }),
    )
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("never removes a fixed key", async () => {
    const removed = await discardOrphanAssets(["branding/logo-light.png", "documents/cv/cv-fr.pdf"])

    expect(removed).toEqual([])
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("skips a key that is not a strict asset key", async () => {
    const removed = await discardOrphanAssets([
      "projets/client/../../branding/portrait.jpg",
      "projets/client/acme/cover.exe",
    ])

    expect(removed).toEqual([])
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("keeps a key another project cites in its case study", async () => {
    const companyId = companyIdOf(await seedCompany())
    const shared = "projets/personal/alpha/shot-1.webp"
    await seedProject(companyId, {
      slug: "beta",
      caseStudyMarkdownFr: `![](/api/assets/${shared})`,
    })

    const removed = await discardOrphanAssets([shared])

    expect(removed).toEqual([])
    expect(r2.send).not.toHaveBeenCalled()
  })
})
