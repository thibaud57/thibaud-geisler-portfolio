import { beforeEach, describe, expect, it } from "vitest"

import { prisma, resetDatabase, seedLoan } from "@/testing/prisma"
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
})
