import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import type { VatDeclarationKind } from "@/generated/prisma/client"
import { isoDayToDate as day } from "@/lib/date-time"
import { adminR2 } from "@/lib/r2"
import { findVatDeclarationsForAdmin } from "@/server/queries/comptabilite"
import type { VatDeclarationInput } from "@/lib/schemas/vat-declaration"
import { declareJanuary } from "@/testing/declarations"
import { pdfFile } from "@/testing/files"
import {
  holdWrite,
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedFebruaryPayments,
  seedInvoicedMission,
  seedKeyboard,
  seedMonthlyVatPublisher,
  seedPublisher,
  seedPurchase,
  seedSelfAssessedPurchase,
  seedUrssafDeclaration,
  seedVatDeclaration,
  storedPurchase,
  storedRecordVersion,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"
import { deletedKeys, uploadedKeys } from "@/testing/upload"

import {
  clearUrssafDeclaration,
  clearVatDeclaration,
  saveUrssafDeclaration,
  saveVatDeclaration,
  type DeclarationWriteError,
} from "./declarations"
import { updatePurchase } from "./purchases"

const DECLARATION_KEY = /^freelance\/comptabilite\/declarations\/.+\.(pdf|png)$/
const PREVIOUS_FILE = {
  fileKey: "freelance/comptabilite/declarations/old.pdf",
  fileName: "old.pdf",
  size: 10,
}
const NOW = new Date("2027-04-10T12:00:00Z")
const JANUARY = day("2027-01-01")
const FEBRUARY = day("2027-02-01")

const pdf = (name = "attestation.pdf") => pdfFile(name)

const urssafRow = (month = FEBRUARY) =>
  prisma.urssafDeclaration.findUniqueOrThrow({ where: { month } })

const vatRow = (kind: VatDeclarationKind, periodStart: Date) =>
  prisma.vatDeclaration.findUniqueOrThrow({
    where: { kind_periodStart: { kind, periodStart } },
  })

const STORED_DEPOSIT = {
  kind: "ACOMPTE_3514",
  periodStart: day("2026-07-01"),
  periodEnd: day("2026-07-31"),
  depositCents: 100000,
} as const

beforeEach(async () => {
  await resetDatabase(ACCOUNTING_TEST_TABLES)
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
})

describe("saveUrssafDeclaration", () => {
  it("creates then updates the URSSAF record of a month", async () => {
    await seedFebruaryPayments()

    const created = await saveUrssafDeclaration(
      FEBRUARY,
      { declaredOn: day("2027-03-20") },
      pdf(),
      { now: NOW },
    )
    const updated = await saveUrssafDeclaration(FEBRUARY, { debitedOn: day("2027-03-31") }, null, {
      now: NOW,
    })

    const stored = await urssafRow()
    expect(created).toEqual({
      ok: true,
      value: { id: stored.id, file: { fileKey: stored.fileKey, previousFileKey: null } },
    })
    expect(updated).toEqual({ ok: true, value: { id: stored.id, file: null } })
    expect(stored).toMatchObject({
      declaredOn: day("2027-03-20"),
      debitedOn: day("2027-03-31"),
      dueOn: day("2027-03-31"),
      fileName: "attestation.pdf",
    })
    expect(stored.fileKey).toMatch(DECLARATION_KEY)
    expect(deletedKeys()).toEqual([])
  })

  it.each([
    ["the current month", day("2027-04-01")],
    ["a month before any payment", JANUARY],
    ["a day that starts no month", day("2027-02-15")],
  ])("refuses %s and removes its file", async (_case, month) => {
    await seedFebruaryPayments()

    const result = await saveUrssafDeclaration(month, { notes: "Note" }, pdf(), { now: NOW })

    expect(result).toEqual({ ok: false, error: { code: "period_not_found" } })
    expect(await prisma.urssafDeclaration.count()).toBe(0)
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  it("saves an empty month that follows an older stored one", async () => {
    await seedUrssafDeclaration({ month: day("2026-12-01"), dueOn: day("2027-01-31") })

    const result = await saveUrssafDeclaration(JANUARY, { notes: "Rien" }, null, { now: NOW })

    expect(result.ok).toBe(true)
  })

  it("refuses a stale version", async () => {
    await seedFebruaryPayments()
    await seedUrssafDeclaration()
    const expectedVersion = await storedRecordVersion(urssafRow())
    await saveUrssafDeclaration(FEBRUARY, { notes: "Première" }, null, { now: NOW })

    const result = await saveUrssafDeclaration(FEBRUARY, { notes: "Seconde" }, null, {
      now: NOW,
      expectedVersion,
    })

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await urssafRow()).notes).toBe("Première")
  })

  it.each([
    ["a record cleared since the form opened", "2027-03-01T00:00:00.000Z", false],
    ["a record created since the form opened without one", null, true],
  ])("refuses %s as stale", async (_case, expectedVersion, stored) => {
    await seedFebruaryPayments()
    if (stored) await seedUrssafDeclaration({ notes: "Autre onglet" })

    const result = await saveUrssafDeclaration(FEBRUARY, { notes: null }, null, {
      now: NOW,
      expectedVersion,
    })

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await prisma.urssafDeclaration.count({ where: { notes: "Autre onglet" } })).toBe(
      stored ? 1 : 0,
    )
  })

  it("freezes the amounts on the first declaration", async () => {
    await seedFebruaryPayments()
    await seedAccountingRate()

    await saveUrssafDeclaration(FEBRUARY, { declaredOn: day("2027-03-20") }, null, { now: NOW })
    const declared = await urssafRow()
    await prisma.invoice.updateMany({ data: { paidOn: day("2027-03-02") } })
    await saveUrssafDeclaration(FEBRUARY, { declaredOn: day("2027-03-21") }, null, { now: NOW })
    const redated = await urssafRow()
    await saveUrssafDeclaration(FEBRUARY, { declaredOn: null }, null, { now: NOW })

    const frozen = { declaredRevenueEuros: 23700, declaredContributionsEuros: 6115 }
    expect(declared).toMatchObject(frozen)
    expect(redated).toMatchObject({ ...frozen, declaredOn: day("2027-03-21") })
    expect(await urssafRow()).toMatchObject({
      declaredRevenueEuros: null,
      declaredContributionsEuros: null,
    })
  })

  it("declares a month without rate with null contributions", async () => {
    await seedFebruaryPayments()

    await saveUrssafDeclaration(FEBRUARY, { declaredOn: day("2027-03-20") }, null, { now: NOW })

    expect(await urssafRow()).toMatchObject({
      declaredRevenueEuros: 23700,
      declaredContributionsEuros: null,
    })
  })

  it("serializes two first saves of the same period", async () => {
    await seedFebruaryPayments()
    const held = await holdWrite(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('urssaf:2027-02'))`
      await tx.urssafDeclaration.create({
        data: { month: FEBRUARY, dueOn: day("2027-03-31"), notes: "Premier" },
      })
    })

    const result = await held.resolveAfterCommit(
      saveUrssafDeclaration(FEBRUARY, { declaredOn: day("2027-03-20") }, null, { now: NOW }),
    )

    expect(result.ok).toBe(true)
    expect(await prisma.urssafDeclaration.findMany()).toMatchObject([
      { notes: "Premier", declaredOn: day("2027-03-20") },
    ])
  })

  it("merges a partial patch into the stored record", async () => {
    await seedFebruaryPayments()
    await seedAccountingRate()
    await saveUrssafDeclaration(FEBRUARY, { declaredOn: day("2027-03-20") }, null, { now: NOW })

    await saveUrssafDeclaration(FEBRUARY, { notes: "Payée en ligne" }, null, { now: NOW })

    expect(await urssafRow()).toMatchObject({
      notes: "Payée en ligne",
      declaredOn: day("2027-03-20"),
      declaredRevenueEuros: 23700,
      declaredContributionsEuros: 6115,
    })
  })

  it("falls back to the default due date when the URSSAF due date is cleared", async () => {
    await seedFebruaryPayments()
    await seedUrssafDeclaration({ dueOn: day("2027-04-30") })
    await saveUrssafDeclaration(FEBRUARY, { notes: "Report" }, null, { now: NOW })
    const kept = await urssafRow()

    await saveUrssafDeclaration(FEBRUARY, { dueOn: null }, null, { now: NOW })

    expect(kept.dueOn).toEqual(day("2027-04-30"))
    expect((await urssafRow()).dueOn).toEqual(day("2027-03-31"))
  })

  it.each([
    ["a debit without a declaration", { debitedOn: day("2027-03-31") }],
    ["a declaration cleared under its debit", { declaredOn: null, debitedOn: day("2027-03-31") }],
    [
      "a debit before the declaration",
      { declaredOn: day("2027-03-20"), debitedOn: day("2027-03-19") },
    ],
  ])("refuses %s and writes nothing", async (_case, patch) => {
    await seedFebruaryPayments()

    const result = await saveUrssafDeclaration(FEBRUARY, patch, null, { now: NOW })

    expect(result).toEqual({ ok: false, error: { code: "debit_without_declaration" } })
    expect(await prisma.urssafDeclaration.count()).toBe(0)
  })

  it("replaces the file and removes the previous object", async () => {
    await seedFebruaryPayments()
    await seedUrssafDeclaration(PREVIOUS_FILE)

    const result = await saveUrssafDeclaration(FEBRUARY, {}, pdf("new.pdf"), { now: NOW })

    const stored = await urssafRow()
    expect(result).toEqual({
      ok: true,
      value: {
        id: stored.id,
        file: { fileKey: stored.fileKey, previousFileKey: PREVIOUS_FILE.fileKey },
      },
    })
    expect(stored.fileName).toBe("new.pdf")
    expect(deletedKeys()).toEqual([PREVIOUS_FILE.fileKey])
  })

  it("refuses a format out of the accepted ones without calling R2", async () => {
    await seedFebruaryPayments()

    const result = await saveUrssafDeclaration(FEBRUARY, {}, new File(["a;b"], "export.csv"), {
      now: NOW,
    })

    expect(result).toEqual({ ok: false, error: { code: "file_type_not_allowed" } })
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("removes the stored file when the transaction fails", async () => {
    await seedFebruaryPayments()
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("connection lost"))

    const saving = saveUrssafDeclaration(FEBRUARY, {}, pdf(), { now: NOW })

    await expect(saving).rejects.toThrow("connection lost")
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })
})

describe("clearUrssafDeclaration", () => {
  it("clears a record and its file", async () => {
    await seedUrssafDeclaration(PREVIOUS_FILE)

    const result = await clearUrssafDeclaration(FEBRUARY)

    expect(result).toEqual({ ok: true, value: { removedFile: PREVIOUS_FILE.fileKey } })
    expect(await prisma.urssafDeclaration.count()).toBe(0)
    expect(deletedKeys()).toEqual([PREVIOUS_FILE.fileKey])
  })

  it("answers not_found for a month without a record", async () => {
    expect(await clearUrssafDeclaration(FEBRUARY)).toEqual({
      ok: false,
      error: { code: "not_found" },
    })
  })
})

describe("saveVatDeclaration", () => {
  it("freezes the base and the collected VAT of a CA3, never its entered amounts", async () => {
    await seedMonthlyVatPublisher()
    const seed = await seedInvoicedMission()
    await seed({ paidOn: day("2027-01-31") })

    const result = await saveVatDeclaration(
      "CA3_MENSUELLE",
      JANUARY,
      { declaredOn: day("2027-02-15"), otherDeductibleCents: 20000 },
      null,
      { now: NOW },
    )

    const stored = await vatRow("CA3_MENSUELLE", JANUARY)
    expect(result).toEqual({ ok: true, value: { id: stored.id, file: null } })
    expect(stored).toMatchObject({
      periodEnd: day("2027-01-31"),
      dueOn: null,
      depositCents: null,
      declaredBaseCents: 1170000,
      declaredCollectedCents: 234000,
      otherDeductibleCents: 20000,
    })
  })

  it("corrects a stored deposit", async () => {
    await seedMonthlyVatPublisher()
    await seedVatDeclaration(STORED_DEPOSIT)

    const result = await saveVatDeclaration(
      "ACOMPTE_3514",
      STORED_DEPOSIT.periodStart,
      { depositCents: 120000 },
      null,
      { now: NOW },
    )

    expect(result.ok).toBe(true)
    expect(await vatRow("ACOMPTE_3514", STORED_DEPOSIT.periodStart)).toMatchObject({
      periodEnd: STORED_DEPOSIT.periodEnd,
      depositCents: 120000,
    })
  })

  // Les acomptes disparaissent avec le réel simplifié : ceux de 2026 viennent de la reprise.
  it("refuses a deposit without a stored record", async () => {
    await seedPublisher({ vatLiableSince: day("2026-01-01"), vatRegime: "REEL_SIMPLIFIE" })

    const result = await saveVatDeclaration(
      "ACOMPTE_3514",
      STORED_DEPOSIT.periodStart,
      { depositCents: 100000 },
      null,
      { now: NOW },
    )

    expect(result).toEqual({ ok: false, error: { code: "period_not_found" } })
  })

  it("updates a stored period of a former regime", async () => {
    await seedMonthlyVatPublisher()
    const formerYear = { kind: "CA12", periodStart: day("2026-01-01") } as const
    await seedVatDeclaration({ ...formerYear, periodEnd: day("2026-12-31") })

    await saveVatDeclaration("CA12", formerYear.periodStart, { notes: "Solde" }, null, { now: NOW })

    expect((await vatRow("CA12", formerYear.periodStart)).notes).toBe("Solde")
  })

  const refusals: readonly {
    title: string
    kind: VatDeclarationKind
    patch: Partial<VatDeclarationInput>
    code: DeclarationWriteError["code"]
  }[] = [
    {
      title: "a deposit emptied of its amount",
      kind: "ACOMPTE_3514",
      patch: { depositCents: null },
      code: "deposit_required",
    },
    {
      title: "a deposit amount on a CA3",
      kind: "CA3_MENSUELLE",
      patch: { depositCents: 100000 },
      code: "deposit_not_allowed",
    },
    {
      title: "a deductible VAT on a deposit",
      kind: "ACOMPTE_3514",
      patch: { otherDeductibleCents: 20000 },
      code: "deductible_not_allowed",
    },
    {
      title: "a debit on an undeclared CA3",
      kind: "CA3_MENSUELLE",
      patch: { debitedOn: day("2027-02-20") },
      code: "debit_without_declaration",
    },
  ]

  it.each(refusals)("refuses $title and writes nothing", async ({ kind, patch, code }) => {
    await seedMonthlyVatPublisher()
    await seedVatDeclaration(STORED_DEPOSIT)
    const before = await prisma.vatDeclaration.findMany()
    const periodStart = kind === "ACOMPTE_3514" ? STORED_DEPOSIT.periodStart : JANUARY

    const result = await saveVatDeclaration(kind, periodStart, patch, null, { now: NOW })

    expect(result).toEqual({ ok: false, error: { code } })
    expect(await prisma.vatDeclaration.findMany()).toEqual(before)
  })

  it("serializes two first saves of the same period", async () => {
    await seedMonthlyVatPublisher()
    const held = await holdWrite(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('vat:CA3_MENSUELLE:2027-01-01'))`
      await tx.vatDeclaration.create({
        data: { kind: "CA3_MENSUELLE", periodStart: JANUARY, periodEnd: day("2027-01-31") },
      })
    })

    const result = await held.resolveAfterCommit(
      saveVatDeclaration("CA3_MENSUELLE", JANUARY, { notes: "Second" }, null, { now: NOW }),
    )

    expect(result.ok).toBe(true)
    expect(await prisma.vatDeclaration.findMany()).toMatchObject([{ notes: "Second" }])
  })
})

describe("clearVatDeclaration", () => {
  it("clears the record of its kind only, with its file", async () => {
    const january = { periodStart: JANUARY, periodEnd: day("2027-01-31") }
    await seedVatDeclaration({ kind: "CA3_MENSUELLE", ...january, ...PREVIOUS_FILE })
    await seedVatDeclaration({ kind: "ACOMPTE_3514", ...january, depositCents: 100000 })

    const result = await clearVatDeclaration("CA3_MENSUELLE", JANUARY)

    expect(result).toEqual({ ok: true, value: { removedFile: PREVIOUS_FILE.fileKey } })
    expect(await prisma.vatDeclaration.findMany()).toMatchObject([{ kind: "ACOMPTE_3514" }])
    expect(deletedKeys()).toEqual([PREVIOUS_FILE.fileKey])
  })
})

describe("saveVatDeclaration with purchases", () => {
  // La facture de janvier (2 340 € de TVA) et l'écran acheté le même mois (200 €).
  async function seedJanuary() {
    await seedMonthlyVatPublisher()
    const seed = await seedInvoicedMission()
    await seed({ paidOn: day("2027-01-31") })
    return seedPurchase()
  }

  it("freezes and attaches the purchases at the first declaration", async () => {
    const screen = await seedJanuary()

    await declareJanuary(NOW)

    const stored = await vatRow("CA3_MENSUELLE", JANUARY)
    expect(stored).toMatchObject({
      declaredCollectedCents: 234000,
      declaredSelfAssessedCents: 0,
      declaredPurchaseVatCents: 20000,
    })
    expect((await storedPurchase(screen)).vatDeclarationId).toBe(stored.id)
  })

  it("freezes the self-assessed VAT of the period", async () => {
    await seedJanuary()
    await seedSelfAssessedPurchase()

    await declareJanuary(NOW)

    expect(await vatRow("CA3_MENSUELLE", JANUARY)).toMatchObject({
      declaredSelfAssessedCents: 2160,
      declaredPurchaseVatCents: 22160,
    })
  })

  it("waits for a purchase write in progress before freezing its VAT", async () => {
    const screen = await seedJanuary()
    const held = await holdWrite((tx) =>
      tx.purchase.update({ where: { id: screen }, data: { vatCents: 18000 } }),
    )

    await held.resolveAfterCommit(declareJanuary(NOW))

    expect((await vatRow("CA3_MENSUELLE", JANUARY)).declaredPurchaseVatCents).toBe(18000)
  })

  it("detaches the purchases when the declaration date is cleared", async () => {
    const screen = await seedJanuary()
    await declareJanuary(NOW)

    await declareJanuary(NOW, null)

    expect((await storedPurchase(screen)).vatDeclarationId).toBeNull()
    expect(await vatRow("CA3_MENSUELLE", JANUARY)).toMatchObject({
      declaredBaseCents: null,
      declaredCollectedCents: null,
      declaredSelfAssessedCents: null,
      declaredPurchaseVatCents: null,
    })
  })

  it("detaches them when the record is deleted", async () => {
    const screen = await seedJanuary()
    await declareJanuary(NOW)

    await clearVatDeclaration("CA3_MENSUELLE", JANUARY)

    expect((await storedPurchase(screen)).vatDeclarationId).toBeNull()
    expect(await prisma.vatDeclaration.count()).toBe(0)
  })

  it("attaches them again when the period is declared once more", async () => {
    const screen = await seedJanuary()
    await declareJanuary(NOW)
    const keyboard = await seedKeyboard()
    await declareJanuary(NOW, null)

    await declareJanuary(NOW)

    const stored = await vatRow("CA3_MENSUELLE", JANUARY)
    expect(stored.declaredPurchaseVatCents).toBe(23000)
    expect((await storedPurchase(screen)).vatDeclarationId).toBe(stored.id)
    expect((await storedPurchase(keyboard)).vatDeclarationId).toBe(stored.id)
  })

  it("keeps the declared amount due when an attached purchase changes", async () => {
    const screen = await seedJanuary()
    await declareJanuary(NOW)

    await updatePurchase(screen, { vatCents: 18000 }, null, NOW)

    const { periods } = await findVatDeclarationsForAdmin(NOW)
    expect(periods.at(-1)).toMatchObject({ periodStart: JANUARY, payableCents: 214000 })
  })

  it("leaves a purchase entered later unattached", async () => {
    await seedJanuary()
    await declareJanuary(NOW)
    const keyboard = await seedKeyboard()

    await saveVatDeclaration("CA3_MENSUELLE", JANUARY, { notes: "Payée" }, null, { now: NOW })

    expect((await storedPurchase(keyboard)).vatDeclarationId).toBeNull()
    expect((await vatRow("CA3_MENSUELLE", JANUARY)).declaredPurchaseVatCents).toBe(20000)
  })
})
