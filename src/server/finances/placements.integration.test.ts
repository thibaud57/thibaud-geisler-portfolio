import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({
  logger: {
    warn: vi.fn(),
    child: vi.fn(() => ({ debug: vi.fn(), warn: vi.fn(), error: vi.fn() })),
  },
}))

import { GET as getPublicAsset } from "@/app/api/assets/[...path]/route"
import { dateColumnIsoDay, isoDayToDate } from "@/lib/date-time"
import {
  companyIdSchema,
  placementIdSchema,
  placementStatementIdSchema,
  type PlacementId,
  type PlacementStatementId,
} from "@/lib/ids"
import type { PlacementInput, StatementInput } from "@/lib/schemas/placement"
import { readAssetBytes } from "@/server/assets/buckets"
import { pdfBytes, pdfFile } from "@/testing/files"
import { refused } from "@/testing/matchers"
import {
  prisma,
  resetDatabase,
  seedInstitution,
  seedPlacement,
  storedRecordVersion,
} from "@/testing/prisma"
import { fakeBucket } from "@/testing/r2"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"
import { mockedAdminR2Send, mockedR2Send } from "@/testing/upload"

import {
  createPlacement,
  deletePlacement,
  deleteStatement,
  saveStatement,
  updatePlacement,
} from "./placements"

const day = isoDayToDate
const TODAY = day("2027-03-15")

const institutionId = async () =>
  companyIdSchema.parse(await seedInstitution("initech-assurances", "Initech Assurances"))

async function placementInput(overrides: Partial<PlacementInput> = {}): Promise<PlacementInput> {
  return {
    name: "ETF Monde",
    companyId: await institutionId(),
    category: "ACTIONS",
    vehicle: "PEA",
    monthlyPaymentCents: 30000,
    paymentDay: 15,
    targetShare: 65,
    status: "EN_COURS",
    notes: null,
    ...overrides,
  }
}

function statementInput(
  placementId: PlacementId,
  overrides: Partial<StatementInput> = {},
): StatementInput {
  return {
    placementId,
    on: day("2027-03-10"),
    valueCents: 1980000,
    paidInCents: 60000,
    ...overrides,
  }
}

// Le relevé du 2026-12-31 du placement de départ, renvoyé à l'identique.
const yearEnd = (placementId: PlacementId, overrides: Partial<StatementInput> = {}) =>
  statementInput(placementId, {
    on: day("2026-12-31"),
    valueCents: 1850000,
    paidInCents: 360000,
    ...overrides,
  })

const save = (
  statementId: PlacementStatementId | null,
  input: StatementInput,
  file: File | null = null,
  version?: string,
) => saveStatement(statementId, input, file, version, TODAY)

async function saved(
  statementId: PlacementStatementId | null,
  input: StatementInput,
  file: File | null = null,
) {
  const result = await save(statementId, input, file)
  if (!result.ok) throw new Error(result.error.code)
  return result.value
}

const storedStatements = async (placementId: PlacementId) =>
  (
    await prisma.placementStatement.findMany({ where: { placementId }, orderBy: { on: "asc" } })
  ).map(({ on, valueCents, paidInCents }) => [dateColumnIsoDay(on), valueCents, paidInCents])

const statementIdOn = async (placementId: PlacementId, isoDay: string) =>
  placementStatementIdSchema.parse(
    (
      await prisma.placementStatement.findUniqueOrThrow({
        where: { placementId_on: { placementId, on: day(isoDay) } },
      })
    ).id,
  )

const placementVersion = (id: PlacementId) =>
  storedRecordVersion(prisma.placement.findUniqueOrThrow({ where: { id } }))

const REPORT_KEY = /^freelance\/finances\/placements\/.+\.pdf$/

let bucket = fakeBucket()

beforeEach(async () => {
  await resetDatabase(FINANCE_TEST_TABLES)
  bucket = fakeBucket()
  mockedAdminR2Send().mockReset().mockImplementation(bucket.send)
  mockedR2Send().mockReset().mockImplementation(fakeBucket().send)
})

describe("createPlacement", () => {
  it("creates a placement without any statement", async () => {
    const input = await placementInput()

    const result = await createPlacement(input)

    const stored = await prisma.placement.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject(input)
    expect(await prisma.placementStatement.count()).toBe(0)
  })

  it("refuses a company that does not exist", async () => {
    const input = await placementInput({ companyId: companyIdSchema.parse("missing") })

    const result = await createPlacement(input)

    expect(result).toEqual(refused("company_not_found"))
  })

  it("refuses a monthly payment without a day", async () => {
    const input = await placementInput({ paymentDay: null })

    const result = await createPlacement(input)

    expect(result).toEqual(refused("payment_day_missing"))
    expect(await prisma.placement.count()).toBe(0)
  })

  it.each([
    ["target_missing", { targetShare: null }],
    ["target_not_allowed", { category: "EPARGNE" as const }],
  ])("refuses a target its category contradicts (%s)", async (code, overrides) => {
    const input = await placementInput(overrides)

    const result = await createPlacement(input)

    expect(result).toEqual(refused(code))
    expect(await prisma.placement.count()).toBe(0)
  })
})

describe("updatePlacement", () => {
  it("writes the whole form", async () => {
    const id = await seedPlacement()
    const input = await placementInput({
      name: "ETF Europe",
      category: "EPARGNE",
      targetShare: null,
    })

    const result = await updatePlacement(id, input, await placementVersion(id))

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.placement.findUniqueOrThrow({ where: { id } })).toMatchObject(input)
  })

  it.each([
    ["company_not_found", { companyId: companyIdSchema.parse("missing") }],
    ["payment_day_missing", { paymentDay: null }],
    ["target_missing", { targetShare: null }],
    ["target_not_allowed", { category: "RETRAITE" as const }],
  ])("refuses the form with %s", async (code, overrides) => {
    const id = await seedPlacement()

    const result = await updatePlacement(id, await placementInput(overrides))

    expect(result).toEqual(refused(code))
  })

  it("answers not found for a placement gone", async () => {
    const id = placementIdSchema.parse("missing")

    const result = await updatePlacement(id, await placementInput())

    expect(result).toEqual(refused("not_found"))
  })

  it.each([
    ["saved", (id: PlacementId) => save(null, statementInput(id))],
    [
      "deleted",
      async (id: PlacementId) => deleteStatement(id, await statementIdOn(id, "2025-12-31")),
    ],
  ])("refuses the placement form once a statement was %s", async (_label, write) => {
    const id = await seedPlacement()
    const version = await placementVersion(id)
    const written = await write(id)

    const result = await updatePlacement(id, await placementInput(), version)

    expect(written.ok).toBe(true)
    expect(result).toEqual(refused("stale"))
  })
})

describe("deletePlacement", () => {
  it("removes its reports with a placement", async () => {
    const id = await seedPlacement()
    await saved(null, statementInput(id), pdfFile("Rapport 2027.pdf"))
    await saved(await statementIdOn(id, "2026-12-31"), yearEnd(id), pdfFile("Rapport 2026.pdf"))

    const result = await deletePlacement(id)

    expect(result.ok).toBe(true)
    expect(await prisma.placement.count()).toBe(0)
    expect(await prisma.placementStatement.count()).toBe(0)
    expect(bucket.writes).toHaveLength(2)
    expect(bucket.objects.size).toBe(0)
  })

  it("answers not found for a placement already gone", async () => {
    const result = await deletePlacement(placementIdSchema.parse("missing"))

    expect(result).toEqual(refused("not_found"))
  })
})

describe("saveStatement", () => {
  it("stores the paid-in amount as entered", async () => {
    const id = await seedPlacement()

    const result = await save(null, statementInput(id), null, await placementVersion(id))

    expect(result).toMatchObject({ ok: true, value: { fileKey: null, previousFileKey: null } })
    expect((await storedStatements(id)).at(-1)).toEqual(["2027-03-10", 1980000, 60000])
  })

  it("never recomputes it", async () => {
    const id = await seedPlacement()
    const statementId = await statementIdOn(id, "2026-12-31")
    await saved(statementId, yearEnd(id, { paidInCents: 270000 }))

    await updatePlacement(id, await placementInput({ monthlyPaymentCents: 50000 }))
    await saved(null, statementInput(id, { on: day("2026-06-30"), paidInCents: 100000 }))
    await saved(statementId, yearEnd(id, { on: day("2026-12-20"), paidInCents: 270000 }))

    expect(await storedStatements(id)).toEqual([
      ["2025-12-31", 1420000, null],
      ["2026-06-30", 1980000, 100000],
      ["2026-12-20", 1850000, 270000],
    ])
  })

  it.each([
    ["a new statement before all the others", null, "2024-12-31"],
    ["the first statement", "2025-12-31", "2025-12-31"],
    ["a statement moved before the first", "2026-12-31", "2024-12-31"],
  ])("refuses a paid-in amount on %s", async (_label, edited, on) => {
    const id = await seedPlacement()
    const statementId = edited === null ? null : await statementIdOn(id, edited)
    const before = await storedStatements(id)

    const result = await save(statementId, statementInput(id, { on: day(on) }))

    expect(result).toEqual(refused("paid_in_on_first"))
    expect(await storedStatements(id)).toEqual(before)
  })

  it("keeps the paid-in amount of a statement that became the first", async () => {
    const id = await seedPlacement()
    await deleteStatement(id, await statementIdOn(id, "2025-12-31"))
    const statementId = await statementIdOn(id, "2026-12-31")

    const result = await save(statementId, yearEnd(id), pdfFile("Rapport 2026.pdf"))

    expect(result.ok).toBe(true)
    expect(await storedStatements(id)).toEqual([["2026-12-31", 1850000, 360000]])
  })

  it("refuses to change the paid-in amount of a statement that became the first", async () => {
    const id = await seedPlacement()
    await deleteStatement(id, await statementIdOn(id, "2025-12-31"))
    const statementId = await statementIdOn(id, "2026-12-31")

    const result = await save(statementId, yearEnd(id, { paidInCents: 270000 }))

    expect(result).toEqual(refused("paid_in_on_first"))
    expect(await storedStatements(id)).toEqual([["2026-12-31", 1850000, 360000]])
  })

  it("clears the paid-in amount of a statement that became the first", async () => {
    const id = await seedPlacement()
    await deleteStatement(id, await statementIdOn(id, "2025-12-31"))
    const statementId = await statementIdOn(id, "2026-12-31")

    const result = await save(statementId, yearEnd(id, { paidInCents: null }))

    expect(result.ok).toBe(true)
    expect(await storedStatements(id)).toEqual([["2026-12-31", 1850000, null]])
  })

  it.each([
    ["a new statement", null],
    ["a statement moved", "2025-12-31"],
  ])("refuses a second statement on a day (%s)", async (_label, edited) => {
    const id = await seedPlacement()
    const statementId = edited === null ? null : await statementIdOn(id, edited)
    const before = await storedStatements(id)

    const result = await save(statementId, yearEnd(id, { paidInCents: null }))

    expect(result).toEqual(refused("statement_date_taken"))
    expect(await storedStatements(id)).toEqual(before)
  })

  it("refuses a statement in the future", async () => {
    const id = await seedPlacement()

    const result = await save(null, statementInput(id, { on: day("2027-03-16") }))

    expect(result).toEqual(refused("statement_in_future"))
    expect(await storedStatements(id)).toHaveLength(2)
  })

  it("keeps the placement of a statement", async () => {
    const id = await seedPlacement()
    const other = await seedPlacement({ statements: [] })
    const statementId = await statementIdOn(id, "2026-12-31")

    const result = await save(
      statementId,
      yearEnd(other, { valueCents: 1860000 }),
      null,
      await placementVersion(id),
    )

    expect(result).toMatchObject({ ok: true, value: { id: statementId } })
    expect((await storedStatements(id)).at(-1)).toEqual(["2026-12-31", 1860000, 360000])
    expect(await storedStatements(other)).toEqual([])
  })

  it("refuses a stale version", async () => {
    const id = await seedPlacement()
    const version = await placementVersion(id)
    await saved(null, statementInput(id))

    const result = await save(await statementIdOn(id, "2026-12-31"), yearEnd(id), null, version)

    expect(result).toEqual(refused("stale"))
  })

  it("answers not found for a statement gone", async () => {
    const id = await seedPlacement()

    const result = await save(placementStatementIdSchema.parse("missing"), statementInput(id))

    expect(result).toEqual(refused("not_found"))
  })
})

describe("statement reports", () => {
  it("stores an encrypted report", async () => {
    const id = await seedPlacement()

    const result = await save(null, statementInput(id), pdfFile("Rapport 2027.pdf"))

    const stored = await prisma.placementStatement.findUniqueOrThrow({
      where: { placementId_on: { placementId: id, on: day("2027-03-10") } },
    })
    expect(result).toEqual({
      ok: true,
      value: { id: stored.id, fileKey: stored.fileKey, previousFileKey: null },
    })
    expect(stored).toMatchObject({ fileName: "Rapport 2027.pdf", size: pdfBytes().byteLength })
    expect(stored.fileKey).toMatch(REPORT_KEY)
    const object = bucket.objects.get(stored.fileKey ?? "")?.body ?? new Uint8Array()
    expect(Buffer.from(object.subarray(0, 4)).toString("ascii")).toBe("TGPF")
    expect(await readAssetBytes(stored.fileKey ?? "")).toEqual(pdfBytes())
  })

  it("answers 404 on the public route", async () => {
    const id = await seedPlacement()
    const { fileKey } = await saved(null, statementInput(id), pdfFile("Rapport.pdf"))
    mockedAdminR2Send().mockClear()

    const response = await getPublicAsset(new Request(`http://localhost/api/assets/${fileKey}`), {
      params: Promise.resolve({ path: (fileKey ?? "").split("/") }),
    })

    expect(response.status).toBe(404)
    expect(mockedAdminR2Send()).not.toHaveBeenCalled()
  })

  it("replaces a report and removes the old file", async () => {
    const id = await seedPlacement()
    const first = await saved(null, statementInput(id), pdfFile("Rapport.pdf"))

    const second = await saved(first.id, statementInput(id), pdfFile("Rapport corrigé.pdf"))

    expect(second.previousFileKey).toBe(first.fileKey)
    expect(second.fileKey).not.toBe(first.fileKey)
    expect([...bucket.objects.keys()]).toEqual([second.fileKey])
  })

  it("keeps the old report when a replacement is refused", async () => {
    const id = await seedPlacement()
    const kept = await saved(null, statementInput(id), pdfFile("Rapport.pdf"))

    const result = await save(
      kept.id,
      statementInput(id, { on: day("2026-12-31") }),
      pdfFile("Rapport corrigé.pdf"),
    )

    expect(result).toEqual(refused("statement_date_taken"))
    expect(
      await prisma.placementStatement.findUniqueOrThrow({ where: { id: kept.id } }),
    ).toMatchObject({ fileKey: kept.fileKey, fileName: "Rapport.pdf" })
    expect(bucket.writes).toHaveLength(2)
    expect([...bucket.objects.keys()]).toEqual([kept.fileKey])
  })

  it("keeps the report when no file is sent", async () => {
    const id = await seedPlacement()
    const first = await saved(null, statementInput(id), pdfFile("Rapport.pdf"))

    const second = await saved(first.id, statementInput(id, { valueCents: 1990000 }))

    expect(second).toEqual({ id: first.id, fileKey: first.fileKey, previousFileKey: null })
    expect([...bucket.objects.keys()]).toEqual([first.fileKey])
  })

  it("removes the file when the write fails", async () => {
    const id = await seedPlacement()
    const statementId = await statementIdOn(id, "2025-12-31")
    const kept = await saved(await statementIdOn(id, "2026-12-31"), yearEnd(id), pdfFile("a.pdf"))

    const result = await save(statementId, yearEnd(id, { paidInCents: null }), pdfFile("b.pdf"))

    expect(result).toEqual(refused("statement_date_taken"))
    expect(bucket.writes).toHaveLength(2)
    expect([...bucket.objects.keys()]).toEqual([kept.fileKey])
  })

  it("removes the file when the placement goes during the deposit", async () => {
    const id = await seedPlacement()
    mockedAdminR2Send().mockImplementationOnce(async (command) => {
      await prisma.placement.delete({ where: { id } })
      return bucket.send(command)
    })

    const result = await save(null, statementInput(id), pdfFile("Rapport.pdf"))

    expect(result).toEqual(refused("not_found"))
    expect(bucket.writes).toHaveLength(1)
    expect(bucket.objects.size).toBe(0)
  })

  it("deposits nothing for a placement gone", async () => {
    const result = await save(
      null,
      statementInput(placementIdSchema.parse("missing")),
      pdfFile("Rapport.pdf"),
    )

    expect(result).toEqual(refused("not_found"))
    expect(mockedAdminR2Send()).not.toHaveBeenCalled()
  })
})

describe("deleteStatement", () => {
  it("removes its report with a statement", async () => {
    const id = await seedPlacement()
    const removed = await saved(null, statementInput(id), pdfFile("Rapport.pdf"))

    const result = await deleteStatement(id, removed.id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await storedStatements(id)).toHaveLength(2)
    expect(bucket.objects.size).toBe(0)
  })

  it("keeps the last statement", async () => {
    const id = await seedPlacement({
      statements: [{ on: day("2026-12-31"), valueCents: 1850000 }],
    })

    const result = await deleteStatement(id, await statementIdOn(id, "2026-12-31"))

    expect(result).toEqual(refused("last_statement"))
    expect(await storedStatements(id)).toHaveLength(1)
  })

  it("refuses to delete the statement of another placement", async () => {
    const id = await seedPlacement()
    const other = await seedPlacement()

    const result = await deleteStatement(id, await statementIdOn(other, "2026-12-31"))

    expect(result).toEqual(refused("not_found"))
    expect(await storedStatements(other)).toHaveLength(2)
  })
})
