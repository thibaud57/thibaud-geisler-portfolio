import { ListObjectsV2Command } from "@aws-sdk/client-s3"
import { beforeEach, describe, expect, it, vi } from "vitest"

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
  },
}))

import { prisma } from "@/lib/prisma"
import { r2 } from "@/lib/r2"
import { activityReportDocumentRow, contractDocumentRow, invoiceRow } from "@/testing/assets"

import { listAssets, loadAssetReferences, matchAssetUsage, toAssetTiles } from "./assets"

describe("listAssets", () => {
  it("follows the continuation token until the listing is exhausted", async () => {
    vi.mocked(r2.send)
      .mockResolvedValueOnce({
        Contents: [{ Key: "a" }],
        IsTruncated: true,
        NextContinuationToken: "t",
      } as never)
      .mockResolvedValueOnce({
        Contents: [{ Key: "b" }],
        IsTruncated: false,
      } as never)

    const entries = await listAssets()

    expect(entries).toHaveLength(2)
    expect(r2.send).toHaveBeenCalledTimes(2)
    const secondCall = vi.mocked(r2.send).mock.calls[1]?.[0] as ListObjectsV2Command
    expect(secondCall.input.ContinuationToken).toBe("t")
  })
})

describe("matchAssetUsage", () => {
  beforeEach(() => {
    vi.mocked(prisma.project.findMany).mockResolvedValue([] as never)
    vi.mocked(prisma.company.findMany).mockResolvedValue([] as never)
    vi.mocked(prisma.contractDocument.findMany).mockResolvedValue([] as never)
    vi.mocked(prisma.activityReportDocument.findMany).mockResolvedValue([] as never)
    vi.mocked(prisma.invoice.findMany).mockResolvedValue([] as never)
  })

  it("names the record that holds a mission document or an invoice", async () => {
    vi.mocked(prisma.contractDocument.findMany).mockResolvedValue([
      contractDocumentRow("freelance/missions/pieces/a.pdf"),
    ] as never)
    vi.mocked(prisma.activityReportDocument.findMany).mockResolvedValue([
      activityReportDocumentRow("freelance/missions/cra/r1/b.png"),
    ] as never)
    vi.mocked(prisma.invoice.findMany).mockResolvedValue([
      invoiceRow("freelance/comptabilite/factures/d.pdf"),
    ] as never)

    const usage = matchAssetUsage(await loadAssetReferences(), [
      "freelance/missions/pieces/a.pdf",
      "freelance/missions/cra/r1/b.png",
      "freelance/comptabilite/factures/d.pdf",
      "freelance/missions/pieces/free.pdf",
    ])

    expect(usage.get("freelance/missions/pieces/a.pdf")).toEqual(["Contrat · Acme"])
    expect(usage.get("freelance/missions/cra/r1/b.png")).toEqual(["CRA janvier 2027 · Acme"])
    expect(usage.get("freelance/comptabilite/factures/d.pdf")).toEqual(["Facture F202701-1 · Acme"])
    expect(usage.get("freelance/missions/pieces/free.pdf")).toEqual([])
  })

  it("resolves a key cited in a project's case study markdown to that project's title", async () => {
    vi.mocked(prisma.project.findMany).mockResolvedValue([
      {
        titleFr: "Projet exemple",
        coverFilename: "projets/client/projet-exemple/cover.webp",
        caseStudyMarkdownFr: "![screenshot](projets/client/projet-exemple/screenshot-1.webp)",
        caseStudyMarkdownEn: null,
      },
    ] as never)

    const usage = matchAssetUsage(await loadAssetReferences(), [
      "projets/client/projet-exemple/screenshot-1.webp",
    ])

    expect(usage.get("projets/client/projet-exemple/screenshot-1.webp")).toEqual(["Projet exemple"])
  })

  it("resolves a key referenced nowhere to an empty list", async () => {
    const usage = matchAssetUsage(await loadAssetReferences(), [
      "branding/logo-horizontal-light.png",
    ])

    expect(usage.get("branding/logo-horizontal-light.png")).toEqual([])
  })
})

describe("toAssetTiles", () => {
  beforeEach(() => {
    vi.mocked(prisma.project.findMany).mockResolvedValue([] as never)
    vi.mocked(prisma.company.findMany).mockResolvedValue([] as never)
    vi.mocked(prisma.contractDocument.findMany).mockResolvedValue([] as never)
  })

  it("shows a mission document under its original file name, any other file under its key name", async () => {
    vi.mocked(prisma.activityReportDocument.findMany).mockResolvedValue([
      activityReportDocumentRow("freelance/missions/cra/r1/0192f3a0.png"),
    ] as never)

    const tiles = toAssetTiles(await loadAssetReferences(), [
      { key: "freelance/missions/cra/r1/0192f3a0.png", size: 10 },
      { key: "branding/portrait.jpg", size: 20 },
    ])

    expect(tiles).toEqual([
      {
        key: "freelance/missions/cra/r1/0192f3a0.png",
        size: 10,
        name: "capture.png",
        usedBy: ["CRA janvier 2027 · Acme"],
      },
      { key: "branding/portrait.jpg", size: 20, name: "portrait.jpg", usedBy: [] },
    ])
  })
})
