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
  loanBalanceIdSchema,
  loanIdSchema,
  loanPhaseIdSchema,
  type LoanBalanceId,
  type LoanId,
} from "@/lib/ids"
import type { LoanFormInput, LoanPhaseInput } from "@/lib/schemas/loan"
import { readAssetBytes } from "@/server/assets/buckets"
import { pdfBytes, pdfFile } from "@/testing/files"
import { loanPhaseLine, suspendedThenResumed } from "@/testing/finances"
import { prisma, resetDatabase, seedLoan, storedRecordVersion } from "@/testing/prisma"
import { fakeBucket } from "@/testing/r2"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"
import { mockedAdminR2Send, mockedR2Send } from "@/testing/upload"

import {
  addLoanDocument,
  createLoan,
  deleteLoan,
  deleteLoanBalance,
  deleteLoanDocument,
  deleteLoanPhase,
  saveLoanBalance,
  saveLoanPhase,
  updateLoan,
} from "./loans"

const day = isoDayToDate
const TODAY = day("2027-03-15")

function loanInput(overrides: Partial<LoanFormInput> = {}): LoanFormInput {
  return {
    name: "Prêt auto",
    kind: "ENTRE_PROCHES",
    direction: "EMPRUNTE",
    companyId: null,
    counterpartyName: "Jane Doe",
    capitalCents: 900000,
    startedOn: day("2025-03-10"),
    balanceCents: 300000,
    balanceOn: day("2027-03-10"),
    paymentCents: 30000,
    insuranceCents: 500,
    rateBp: 390,
    chargeDay: 10,
    notes: null,
    ...overrides,
  }
}

function phaseInput(overrides: Partial<LoanPhaseInput> = {}): LoanPhaseInput {
  return {
    nature: "SUSPENSION",
    startsOn: day("2027-04-01"),
    endsOn: day("2027-09-30"),
    rateBp: 0,
    paymentCents: 0,
    insuranceCents: 0,
    ...overrides,
  }
}

const amortisation = (from: string, to: string | null) =>
  loanPhaseLine({ startsOn: day(from), endsOn: to === null ? null : day(to) })

const storedPhases = (loanId: LoanId) =>
  prisma.loanPhase.findMany({ where: { loanId }, orderBy: { startsOn: "asc" } })

const storedSpans = async (loanId: LoanId) =>
  (await storedPhases(loanId)).map(({ nature, startsOn, endsOn }) => [
    nature,
    dateColumnIsoDay(startsOn),
    endsOn ? dateColumnIsoDay(endsOn) : null,
  ])

const storedBalances = async (loanId: LoanId) =>
  (await prisma.loanBalance.findMany({ where: { loanId }, orderBy: { on: "asc" } })).map(
    ({ on, balanceCents }) => [dateColumnIsoDay(on), balanceCents],
  )

const storedLoan = (id: LoanId) => prisma.loan.findUniqueOrThrow({ where: { id } })

const loanVersion = (id: LoanId) => storedRecordVersion(storedLoan(id))

const firstPhaseId = async (loanId: LoanId) =>
  loanPhaseIdSchema.parse((await storedPhases(loanId))[0]?.id)

const firstBalanceId = async (loanId: LoanId) =>
  loanBalanceIdSchema.parse(
    (await prisma.loanBalance.findFirstOrThrow({ where: { loanId }, orderBy: { on: "asc" } })).id,
  )

const refused = (code: string) => ({ ok: false, error: { code } })

const DOCUMENT_KEY = /^freelance\/finances\/dettes\/.+\.pdf$/

let bucket = fakeBucket()

async function deposited(loanId: LoanId, name = "Offre de prêt.pdf") {
  const result = await addLoanDocument(loanId, pdfFile(name))
  if (!result.ok) throw new Error(result.error.code)
  return result.value
}

beforeEach(async () => {
  await resetDatabase(FINANCE_TEST_TABLES)
  bucket = fakeBucket()
  mockedAdminR2Send().mockReset().mockImplementation(bucket.send)
  mockedR2Send().mockReset().mockImplementation(fakeBucket().send)
})

describe("createLoan", () => {
  it("creates a loan with its first balance and an open amortisation phase", async () => {
    const result = await createLoan(loanInput(), TODAY)

    const stored = await prisma.loan.findFirstOrThrow()
    const id = loanIdSchema.parse(stored.id)
    expect(result).toEqual({ ok: true, value: { id } })
    expect(stored).toMatchObject({ name: "Prêt auto", counterpartyName: "Jane Doe" })
    expect(await storedBalances(id)).toEqual([["2027-03-10", 300000]])
    expect(await storedPhases(id)).toMatchObject([
      {
        nature: "AMORTISSEMENT",
        startsOn: day("2025-03-10"),
        endsOn: null,
        rateBp: 390,
        paymentCents: 30000,
        insuranceCents: 500,
      },
    ])
  })

  it("refuses a company that does not exist", async () => {
    const companyId = companyIdSchema.parse("missing")

    const result = await createLoan(loanInput({ kind: "IMMOBILIER", companyId }), TODAY)

    expect(result).toEqual(refused("company_not_found"))
  })

  it.each([
    ["in the future", "2027-03-16"],
    ["before the loan starts", "2025-03-09"],
  ])("refuses a balance %s", async (_label, on) => {
    const result = await createLoan(loanInput({ balanceOn: day(on) }), TODAY)

    expect(result).toEqual(refused("balance_out_of_range"))
    expect(await prisma.loan.count()).toBe(0)
  })
})

describe("updateLoan", () => {
  it("writes the form's payment on the phase of the day", async () => {
    const id = await seedLoan({
      phases: [amortisation("2025-03-10", "2027-05-31"), amortisation("2027-06-01", null)],
    })

    const result = await updateLoan(id, loanInput(), await loanVersion(id), TODAY)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedPhases(id)).toMatchObject([
      { rateBp: 390, paymentCents: 30000, insuranceCents: 500 },
      { rateBp: 0, paymentCents: 25000, insuranceCents: 400 },
    ])
  })

  it.each([
    [
      "a suspension phase",
      [{ ...amortisation("2025-03-10", null), nature: "SUSPENSION" as const, paymentCents: 0 }],
    ],
    ["a phase yet to start", [amortisation("2027-04-01", null)]],
  ])("leaves %s untouched", async (_label, phases) => {
    const id = await seedLoan({ phases })
    const before = await storedPhases(id)

    const result = await updateLoan(id, loanInput({ notes: "Accord" }), undefined, TODAY)

    expect(result.ok).toBe(true)
    expect(await storedPhases(id)).toEqual(before)
    expect((await storedLoan(id)).notes).toBe("Accord")
  })

  it("corrects the balance of a day and adds one on a new day", async () => {
    const id = await seedLoan()

    await updateLoan(id, loanInput({ balanceCents: 290000 }), undefined, TODAY)
    await updateLoan(
      id,
      loanInput({ balanceCents: 270000, balanceOn: day("2027-03-12") }),
      undefined,
      TODAY,
    )

    expect(await storedBalances(id)).toEqual([
      ["2027-03-10", 290000],
      ["2027-03-12", 270000],
    ])
  })

  it("clears the other counterparty when the kind changes", async () => {
    const id = await seedLoan()
    const companyId = companyIdSchema.parse((await storedLoan(id)).companyId)
    const both = { companyId, counterpartyName: "Jane Doe" }

    await updateLoan(id, loanInput({ ...both, kind: "ENTRE_PROCHES" }), undefined, TODAY)
    const between = await storedLoan(id)
    await updateLoan(id, loanInput({ ...both, kind: "IMMOBILIER" }), undefined, TODAY)
    const bank = await storedLoan(id)

    expect(between).toMatchObject({ companyId: null, counterpartyName: "Jane Doe" })
    expect(bank).toMatchObject({ companyId, counterpartyName: null })
  })

  it("refuses a start moved after a balance", async () => {
    const id = await seedLoan()

    const result = await updateLoan(
      id,
      loanInput({ startedOn: day("2027-03-11"), balanceOn: day("2027-03-12") }),
      undefined,
      TODAY,
    )

    expect(result).toEqual(refused("start_after_balance"))
    expect((await storedLoan(id)).startedOn).toEqual(day("2025-03-10"))
  })

  it("refuses a balance in the future", async () => {
    const id = await seedLoan()

    const result = await updateLoan(
      id,
      loanInput({ balanceOn: day("2027-03-16") }),
      undefined,
      TODAY,
    )

    expect(result).toEqual(refused("balance_out_of_range"))
    expect(await storedBalances(id)).toEqual([["2027-03-10", 300000]])
  })

  it.each([
    ["a phase was saved", (id: LoanId) => saveLoanPhase(id, null, phaseInput())],
    ["a phase was deleted", async (id: LoanId) => deleteLoanPhase(id, await firstPhaseId(id))],
    [
      "a balance was saved",
      (id: LoanId) =>
        saveLoanBalance(
          id,
          null,
          { on: day("2027-03-12"), balanceCents: 270000 },
          undefined,
          TODAY,
        ),
    ],
    [
      "a balance was deleted",
      async (id: LoanId) => deleteLoanBalance(id, await firstBalanceId(id)),
    ],
  ])("refuses the loan form once %s", async (_label, write) => {
    const id = await seedLoan({
      balances: [
        { on: day("2027-02-10"), balanceCents: 325000 },
        { on: day("2027-03-10"), balanceCents: 300000 },
      ],
    })
    const version = await loanVersion(id)
    const written = await write(id)

    const result = await updateLoan(id, loanInput(), version, TODAY)

    expect(written.ok).toBe(true)
    expect(result).toEqual(refused("stale"))
  })
})

describe("deleteLoan", () => {
  it("deletes a loan and returns the keys of its files", async () => {
    const id = await seedLoan()
    const fileKey = "freelance/finances/dettes/abc.pdf"
    await prisma.loanDocument.create({
      data: { loanId: id, fileKey, fileName: "Offre de prêt.pdf", size: 10 },
    })

    const result = await deleteLoan(id)

    expect(result).toEqual({ ok: true, value: [fileKey] })
    expect(await prisma.loan.count()).toBe(0)
  })

  it("answers not found for a loan already gone", async () => {
    const result = await deleteLoan(loanIdSchema.parse("missing"))

    expect(result).toEqual(refused("not_found"))
  })
})

describe("saveLoanPhase", () => {
  it("splits the phase a new one falls into", async () => {
    const id = await seedLoan()

    const result = await saveLoanPhase(id, null, phaseInput(), await loanVersion(id))

    expect(result.ok).toBe(true)
    expect(await storedSpans(id)).toEqual([
      ["AMORTISSEMENT", "2025-03-10", "2027-03-31"],
      ["SUSPENSION", "2027-04-01", "2027-09-30"],
      ["AMORTISSEMENT", "2027-10-01", null],
    ])
    expect((await storedPhases(id))[2]).toMatchObject({
      rateBp: 0,
      paymentCents: 25000,
      insuranceCents: 400,
    })
  })

  it("ends the open phase the day before a new open one", async () => {
    const id = await seedLoan()

    await saveLoanPhase(
      id,
      null,
      phaseInput({ nature: "AMORTISSEMENT", startsOn: day("2029-06-10"), endsOn: null }),
    )

    expect(await storedSpans(id)).toEqual([
      ["AMORTISSEMENT", "2025-03-10", "2029-06-09"],
      ["AMORTISSEMENT", "2029-06-10", null],
    ])
  })

  it.each([
    [
      "starts with the phase it splits",
      "2027-01-01",
      "2027-03-31",
      [
        ["SUSPENSION", "2027-01-01", "2027-03-31"],
        ["AMORTISSEMENT", "2027-04-01", "2027-12-31"],
      ],
    ],
    [
      "ends with the phase it splits",
      "2027-07-01",
      "2027-12-31",
      [
        ["AMORTISSEMENT", "2027-01-01", "2027-06-30"],
        ["SUSPENSION", "2027-07-01", "2027-12-31"],
      ],
    ],
  ])("creates no empty part when the new phase %s", async (_label, from, to, expected) => {
    const id = await seedLoan({ phases: [amortisation("2027-01-01", "2027-12-31")] })

    await saveLoanPhase(id, null, phaseInput({ startsOn: day(from), endsOn: day(to) }))

    expect(await storedSpans(id)).toEqual(expected)
  })

  it.each([
    ["straddles two others", "2027-05-01", "2027-06-30"],
    ["has the dates of another", "2025-03-10", "2027-05-31"],
  ])("refuses a phase that %s", async (_label, from, to) => {
    const id = await seedLoan({
      phases: [amortisation("2025-03-10", "2027-05-31"), amortisation("2027-06-01", null)],
    })
    const before = await storedPhases(id)

    const result = await saveLoanPhase(
      id,
      null,
      phaseInput({ startsOn: day(from), endsOn: day(to) }),
    )

    expect(result).toEqual(refused("phase_overlap"))
    expect(await storedPhases(id)).toEqual(before)
  })

  it("refuses an open phase that is not the last", async () => {
    const id = await seedLoan()

    const result = await saveLoanPhase(
      id,
      null,
      phaseInput({ startsOn: day("2025-01-01"), endsOn: null }),
    )

    expect(result).toEqual(refused("open_phase_not_last"))
    expect(await storedPhases(id)).toHaveLength(1)
  })

  it("refuses an open phase set inside a dated one", async () => {
    const id = await seedLoan({ phases: [amortisation("2025-03-10", "2027-12-31")] })

    const result = await saveLoanPhase(
      id,
      null,
      phaseInput({ startsOn: day("2027-04-01"), endsOn: null }),
    )

    expect(result).toEqual(refused("phase_overlap"))
    expect(await storedPhases(id)).toHaveLength(1)
  })

  // La suivante ne commence pas le lendemain : le trou est voulu, elle ne bouge pas.
  it("moves a phase without splitting its neighbour", async () => {
    const id = await seedLoan({
      phases: [amortisation("2025-03-10", "2027-05-31"), amortisation("2027-07-01", "2027-12-31")],
    })
    const phaseId = await firstPhaseId(id)

    const moved = await saveLoanPhase(
      id,
      phaseId,
      phaseInput({ startsOn: day("2025-03-10"), endsOn: day("2027-04-30") }),
    )
    const overlapping = await saveLoanPhase(
      id,
      phaseId,
      phaseInput({ startsOn: day("2027-07-01"), endsOn: day("2027-09-30") }),
    )

    expect(moved).toEqual({ ok: true, value: { id: phaseId } })
    expect(overlapping).toEqual(refused("phase_overlap"))
    expect(await storedSpans(id)).toEqual([
      ["SUSPENSION", "2025-03-10", "2027-04-30"],
      ["AMORTISSEMENT", "2027-07-01", "2027-12-31"],
    ])
  })

  const suspensionId = async (loanId: LoanId) =>
    loanPhaseIdSchema.parse((await storedPhases(loanId))[1]?.id)

  it.each([
    ["2027-06-30", "2027-07-01"],
    ["2027-11-30", "2027-12-01"],
  ])("moves the next phase with an end moved to %s", async (end, next) => {
    const id = await seedLoan({ phases: [...suspendedThenResumed] })

    const result = await saveLoanPhase(
      id,
      await suspensionId(id),
      phaseInput({ endsOn: day(end) }),
      await loanVersion(id),
    )

    expect(result.ok).toBe(true)
    expect(await storedSpans(id)).toEqual([
      ["AMORTISSEMENT", "2025-03-10", "2027-03-31"],
      ["SUSPENSION", "2027-04-01", end],
      ["AMORTISSEMENT", next, null],
    ])
  })

  it("writes nothing when the end swallows the next phase", async () => {
    const [first, suspension] = suspendedThenResumed
    const id = await seedLoan({
      phases: [first, suspension, amortisation("2027-10-01", "2027-12-31")],
    })
    const before = await storedPhases(id)

    const result = await saveLoanPhase(
      id,
      await suspensionId(id),
      phaseInput({ endsOn: day("2028-01-31") }),
    )

    expect(result).toEqual(refused("phase_overlap"))
    expect(await storedPhases(id)).toEqual(before)
  })

  it("refuses a stale version", async () => {
    const id = await seedLoan()
    const version = await loanVersion(id)
    await saveLoanPhase(id, null, phaseInput())

    const result = await saveLoanPhase(
      id,
      null,
      phaseInput({ startsOn: day("2028-04-01"), endsOn: day("2028-09-30") }),
      version,
    )

    expect(result).toEqual(refused("stale"))
  })

  it("answers not found for a phase of another loan", async () => {
    const id = await seedLoan()
    const other = await seedLoan()

    const result = await saveLoanPhase(id, await firstPhaseId(other), phaseInput())

    expect(result).toEqual(refused("not_found"))
  })
})

describe("saveLoanBalance", () => {
  const save = (id: LoanId, balanceId: LoanBalanceId | null, on: string, balanceCents: number) =>
    saveLoanBalance(id, balanceId, { on: day(on), balanceCents }, undefined, TODAY)

  it("corrects the balance of a day and adds one on a new day", async () => {
    const id = await seedLoan()

    await save(id, null, "2027-03-12", 270000)
    await save(id, null, "2027-03-12", 265000)

    expect(await storedBalances(id)).toEqual([
      ["2027-03-10", 300000],
      ["2027-03-12", 265000],
    ])
  })

  it("moves a balance edited by its id onto a free day", async () => {
    const id = await seedLoan()
    const balanceId = await firstBalanceId(id)

    const result = await save(id, balanceId, "2027-03-12", 280000)

    expect(result).toEqual({ ok: true, value: { id: balanceId } })
    expect(await storedBalances(id)).toEqual([["2027-03-12", 280000]])
  })

  it("refuses to move a balance onto a taken day", async () => {
    const id = await seedLoan()
    await save(id, null, "2027-03-12", 270000)

    const result = await save(id, await firstBalanceId(id), "2027-03-12", 280000)

    expect(result).toEqual(refused("balance_date_taken"))
    expect(await storedBalances(id)).toEqual([
      ["2027-03-10", 300000],
      ["2027-03-12", 270000],
    ])
  })

  it.each([
    ["in the future", "2027-03-16"],
    ["before the loan starts", "2025-03-09"],
  ])("refuses a balance in the future or before the loan starts (%s)", async (_label, on) => {
    const id = await seedLoan()

    const result = await save(id, null, on, 270000)

    expect(result).toEqual(refused("balance_out_of_range"))
    expect(await storedBalances(id)).toEqual([["2027-03-10", 300000]])
  })
})

describe("deleteLoanBalance", () => {
  it("keeps the last balance", async () => {
    const id = await seedLoan()

    const result = await deleteLoanBalance(id, await firstBalanceId(id))

    expect(result).toEqual(refused("last_balance"))
    expect(await storedBalances(id)).toEqual([["2027-03-10", 300000]])
  })
})

describe("addLoanDocument", () => {
  it("stores an encrypted document", async () => {
    const id = await seedLoan()

    const result = await addLoanDocument(id, pdfFile("Offre de prêt.pdf"))

    const stored = await prisma.loanDocument.findFirstOrThrow()
    expect(result).toEqual({
      ok: true,
      value: { id: stored.id, fileKey: stored.fileKey, previousFileKey: null },
    })
    expect(stored).toMatchObject({
      loanId: id,
      fileName: "Offre de prêt.pdf",
      size: pdfBytes().byteLength,
    })
    expect(stored.fileKey).toMatch(DOCUMENT_KEY)
    const object = bucket.objects.get(stored.fileKey)?.body ?? new Uint8Array()
    expect(Buffer.from(object.subarray(0, 4)).toString("ascii")).toBe("TGPF")
    expect(await readAssetBytes(stored.fileKey)).toEqual(pdfBytes())
  })

  it("answers 404 on the public route", async () => {
    const { fileKey } = await deposited(await seedLoan())
    mockedAdminR2Send().mockClear()

    const response = await getPublicAsset(new Request(`http://localhost/api/assets/${fileKey}`), {
      params: Promise.resolve({ path: fileKey.split("/") }),
    })

    expect(response.status).toBe(404)
    expect(mockedAdminR2Send()).not.toHaveBeenCalled()
  })

  it("refuses a loan already gone before any deposit", async () => {
    const result = await addLoanDocument(loanIdSchema.parse("missing"), pdfFile("offre.pdf"))

    expect(result).toEqual(refused("not_found"))
    expect(mockedAdminR2Send()).not.toHaveBeenCalled()
  })

  it("removes the file when the write fails", async () => {
    const id = await seedLoan()
    // Le prêt disparaît pendant le dépôt : l'écriture, sous le verrou, ne le trouve plus.
    mockedAdminR2Send().mockImplementationOnce(async (command) => {
      await prisma.loan.delete({ where: { id } })
      return bucket.send(command)
    })

    const result = await addLoanDocument(id, pdfFile("offre.pdf"))

    expect(result).toEqual(refused("not_found"))
    expect(bucket.writes).toHaveLength(1)
    expect(bucket.objects.size).toBe(0)
  })

  it("changes the version of the loan", async () => {
    const id = await seedLoan()
    const version = await loanVersion(id)
    await deposited(id)

    const result = await updateLoan(id, loanInput(), version, TODAY)

    expect(result).toEqual(refused("stale"))
  })

  it("removes its files with the loan", async () => {
    const id = await seedLoan()
    await deposited(id)
    await deposited(id, "Tableau.pdf")

    await deleteLoan(id)

    expect(bucket.writes).toHaveLength(2)
    expect(bucket.objects.size).toBe(0)
  })
})

describe("deleteLoanDocument", () => {
  it("deletes one document and its file", async () => {
    const id = await seedLoan()
    const removed = await deposited(id)
    const kept = await deposited(id, "Tableau.pdf")

    const result = await deleteLoanDocument(id, removed.id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.loanDocument.findMany()).toMatchObject([{ id: kept.id }])
    expect([...bucket.objects.keys()]).toEqual([kept.fileKey])
  })
})

describe("children of another loan", () => {
  it.each([
    [
      "delete its phase",
      async (id: LoanId, other: LoanId) => deleteLoanPhase(id, await firstPhaseId(other)),
    ],
    [
      "save its balance",
      async (id: LoanId, other: LoanId) =>
        saveLoanBalance(
          id,
          await firstBalanceId(other),
          { on: day("2027-03-12"), balanceCents: 270000 },
          undefined,
          TODAY,
        ),
    ],
    [
      "delete its balance",
      async (id: LoanId, other: LoanId) => deleteLoanBalance(id, await firstBalanceId(other)),
    ],
    [
      "delete its document",
      async (id: LoanId, other: LoanId) => deleteLoanDocument(id, (await deposited(other)).id),
    ],
  ])("refuses to %s", async (_label, write) => {
    const id = await seedLoan()
    const other = await seedLoan()

    const result = await write(id, other)

    expect(result).toEqual(refused("not_found"))
    expect(await storedPhases(other)).toHaveLength(1)
    expect(await storedBalances(other)).toEqual([["2027-03-10", 300000]])
  })

  it("keeps the document and its file", async () => {
    const id = await seedLoan()
    const other = await seedLoan()
    const { id: documentId, fileKey } = await deposited(other)

    await deleteLoanDocument(id, documentId)

    expect(await prisma.loanDocument.count()).toBe(1)
    expect([...bucket.objects.keys()]).toEqual([fileKey])
  })
})
