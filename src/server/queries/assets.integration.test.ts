import { beforeEach, describe, expect, it } from "vitest"

import { prisma, resetDatabase, seedLoan, seedPlacement } from "@/testing/prisma"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"

import { loadAssetReferences, toAssetTiles } from "./assets"

beforeEach(() => resetDatabase(FINANCE_TEST_TABLES))

describe("loadAssetReferences", () => {
  it("counts a loan document as used", async () => {
    const loanId = await seedLoan()
    const key = "freelance/finances/dettes/0192f3a0.pdf"
    await prisma.loanDocument.create({
      data: { loanId, fileKey: key, fileName: "Offre de prêt.pdf", size: 10 },
    })

    const tiles = toAssetTiles(await loadAssetReferences(), [{ key, size: 10 }])

    expect(tiles).toEqual([{ key, size: 10, name: "Offre de prêt.pdf", usedBy: ["Prêt auto"] }])
  })

  it("counts a report as used", async () => {
    const key = "freelance/finances/placements/0192f3a0.pdf"
    const placementId = await seedPlacement({ statements: [] })
    await prisma.placementStatement.create({
      data: {
        placementId,
        on: new Date("2026-12-31"),
        valueCents: 1850000,
        fileKey: key,
        fileName: "Rapport 2026.pdf",
        size: 10,
      },
    })

    const tiles = toAssetTiles(await loadAssetReferences(), [{ key, size: 10 }])

    expect(tiles).toEqual([{ key, size: 10, name: "Rapport 2026.pdf", usedBy: ["ETF Monde"] }])
  })
})
