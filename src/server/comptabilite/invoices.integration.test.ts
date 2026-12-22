import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import { isoDayToDate } from "@/lib/date-time"
import { activityReportIdSchema, invoiceIdSchema } from "@/lib/ids"
import { adminR2 } from "@/lib/r2"
import type { InvoiceCreateInput, InvoiceUpdateInput } from "@/lib/schemas/invoice"
import { deleteActivityReport } from "@/server/missions/activity-reports"
import { updateMissionPhase } from "@/server/missions/phases"
import { lockRow } from "@/server/record-version"
import { pdfBytes } from "@/testing/files"
import {
  holdWrite,
  prisma,
  resetDatabase,
  seedActivityReport,
  seedClientMission,
  seedInvoice,
  seedMissionPhase,
  storedRecordVersion,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"
import { deletedKeys, uploadedKeys } from "@/testing/upload"

import { createInvoice, deleteInvoice, updateInvoice } from "./invoices"

const INVOICES_KEY = /^freelance\/comptabilite\/factures\/.+\.pdf$/
const PREVIOUS_KEY = "freelance/comptabilite/factures/old.pdf"
const UNKNOWN_ID = "0198a000-0000-7000-8000-000000000000"
// Postérieur aux paiements des tests.
const NOW = new Date("2027-03-15T12:00:00Z")
// Déjà le 15 février à Paris, encore le 14 en UTC.
const PARIS_MIDNIGHT_PASSED = new Date("2027-02-14T23:30:00Z")

const pdf = (name = "facture.pdf") => new File([pdfBytes()], name)

// Acme cliente, Globex intermédiaire et cocontractant de la phase, CRA de janvier 2027.
async function seedMission(workedDays = 19.5) {
  const { acme, globex, opportunityId } = await seedClientMission()
  const phaseId = await seedMissionPhase(opportunityId, globex)
  const reportId = await seedActivityReport(opportunityId, phaseId, { workedDays })
  return { acme, globex, opportunityId, phaseId, reportId }
}

type Mission = Awaited<ReturnType<typeof seedMission>>

function createInput(
  mission: Pick<Mission, "reportId">,
  overrides: Partial<InvoiceCreateInput> = {},
): InvoiceCreateInput {
  return {
    activityReportId: mission.reportId,
    number: "F202701-1",
    issuedOn: isoDayToDate("2027-01-31"),
    paidOn: null,
    unit: "JOUR",
    vatRateBp: 2000,
    vatBaseCents: null,
    notes: null,
    ...overrides,
  }
}

function seedMissionInvoice(
  mission: Mission,
  data: Partial<Parameters<typeof seedInvoice>[0]> = {},
) {
  return seedInvoice({
    opportunityId: mission.opportunityId,
    phaseId: mission.phaseId,
    contractorId: mission.globex,
    ...data,
  })
}

const seedStoredPdfInvoice = (mission: Mission) =>
  seedMissionInvoice(mission, { fileKey: PREVIOUS_KEY, fileName: "old.pdf", size: 10 })

const storedInvoice = (id: string) => prisma.invoice.findUniqueOrThrow({ where: { id } })

const storedVersion = (id: string) => storedRecordVersion(storedInvoice(id))

beforeEach(async () => {
  await resetDatabase(ACCOUNTING_TEST_TABLES)
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
})

describe("createInvoice", () => {
  it("creates an invoice from a report with its defaults", async () => {
    const mission = await seedMission()

    const result = await createInvoice(createInput(mission), null, NOW)

    const stored = await prisma.invoice.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      quantity: 19.5,
      dailyRate: 600,
      unit: "JOUR",
      opportunityId: mission.opportunityId,
      phaseId: mission.phaseId,
      contractorId: mission.globex,
      month: isoDayToDate("2027-01-01"),
      fileKey: null,
    })
  })

  it("keeps the entered quantity and daily rate and stores the PDF", async () => {
    const mission = await seedMission()

    await createInvoice(
      createInput(mission, { unit: "HEURE", quantity: 30.25, dailyRate: 700 }),
      pdf("janvier.pdf"),
      NOW,
    )

    const stored = await prisma.invoice.findFirstOrThrow()
    expect(stored).toMatchObject({
      unit: "HEURE",
      quantity: 30.25,
      dailyRate: 700,
      fileName: "janvier.pdf",
      size: pdfBytes().byteLength,
    })
    expect(stored.fileKey).toMatch(INVOICES_KEY)
    expect(uploadedKeys()).toEqual([stored.fileKey])
    expect(deletedKeys()).toEqual([])
  })

  interface Refusal {
    readonly title: string
    readonly code: string
    readonly workedDays?: number
    readonly arrange?: (mission: Mission) => Promise<unknown>
    readonly overrides?: Partial<InvoiceCreateInput>
    readonly beforeDeposit?: true
  }

  const refusals: readonly Refusal[] = [
    {
      title: "an unknown report",
      code: "report_not_found",
      overrides: { activityReportId: activityReportIdSchema.parse(UNKNOWN_ID) },
    },
    {
      title: "an opportunity no longer accepted",
      code: "opportunity_not_accepted",
      arrange: ({ opportunityId }) =>
        prisma.opportunity.update({ where: { id: opportunityId }, data: { status: "EN_PAUSE" } }),
    },
    {
      title: "a report already invoiced",
      code: "invoice_exists",
      arrange: (mission) => seedMissionInvoice(mission, { number: "F202701-9" }),
    },
    {
      title: "a number already taken",
      code: "number_taken",
      arrange: (mission) => seedMissionInvoice(mission, { month: isoDayToDate("2026-12-01") }),
    },
    {
      title: "a malformed number",
      code: "number_invalid",
      overrides: { number: "INV-2" },
      beforeDeposit: true,
    },
    {
      title: "a number of another month than the issue date",
      code: "number_month_mismatch",
      overrides: { number: "F202702-2" },
      beforeDeposit: true,
    },
    { title: "a report without any worked day", code: "quantity_required", workedDays: 0 },
    { title: "hours without a quantity", code: "quantity_required", overrides: { unit: "HEURE" } },
    {
      title: "a taxable base above the total",
      code: "vat_base_exceeds_total",
      overrides: { vatBaseCents: 1_170_001 },
    },
    {
      title: "a taxable base without a VAT rate",
      code: "vat_base_without_rate",
      overrides: { vatRateBp: null, vatBaseCents: 500_000 },
    },
    {
      title: "an issue date before the service month",
      code: "issued_before_month",
      overrides: { number: "F202612-1", issuedOn: isoDayToDate("2026-12-31") },
    },
  ]

  it.each(refusals)(
    "refuses $title and leaves nothing behind",
    async ({ code, workedDays, arrange, overrides, beforeDeposit }) => {
      const mission = await seedMission(workedDays)
      await arrange?.(mission)
      const count = await prisma.invoice.count()

      const result = await createInvoice(createInput(mission, overrides), pdf(), NOW)

      expect(result).toEqual({ ok: false, error: { code } })
      expect(await prisma.invoice.count()).toBe(count)
      expect(uploadedKeys()).toHaveLength(beforeDeposit ? 0 : 1)
      expect(deletedKeys()).toEqual(uploadedKeys())
    },
  )

  it("accepts a payment dated today in Paris", async () => {
    const mission = await seedMission()
    const input = createInput(mission, { paidOn: isoDayToDate("2027-02-15") })

    const result = await createInvoice(input, null, PARIS_MIDNIGHT_PASSED)

    expect(result).toMatchObject({ ok: true })
  })

  it("refuses a payment dated tomorrow and leaves nothing behind", async () => {
    const mission = await seedMission()
    const input = createInput(mission, { paidOn: isoDayToDate("2027-02-16") })

    const result = await createInvoice(input, pdf(), PARIS_MIDNIGHT_PASSED)

    expect(result).toEqual({ ok: false, error: { code: "paid_in_future" } })
    expect(await prisma.invoice.count()).toBe(0)
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  it("refuses a report deleted while the creation was waiting for the lock", async () => {
    const mission = await seedMission()
    const held = await holdWrite(async (tx) => {
      await lockRow(tx, "Opportunity", mission.opportunityId)
      await tx.activityReport.delete({ where: { id: mission.reportId } })
    })

    const result = await held.resolveAfterCommit(createInvoice(createInput(mission), null, NOW))

    expect(result).toEqual({ ok: false, error: { code: "report_not_found" } })
  })
})

describe("updateInvoice", () => {
  it("updates a paid invoice and refuses a stale version", async () => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission, { paidOn: isoDayToDate("2027-02-15") })
    const openedVersion = await storedVersion(id)

    const first = await updateInvoice(id, { dailyRate: 650 }, null, NOW, openedVersion)
    const second = await updateInvoice(id, { dailyRate: 700 }, null, NOW, openedVersion)

    expect(first).toEqual({ ok: true, value: { id, file: null } })
    expect(second).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedInvoice(id)).dailyRate).toBe(650)
  })

  it("clears the fields patched to null and keeps the absent ones", async () => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission, {
      paidOn: isoDayToDate("2027-02-15"),
      notes: "Note",
      vatBaseCents: 500_000,
    })

    await updateInvoice(id, { paidOn: null, vatBaseCents: null }, null, NOW)

    expect(await storedInvoice(id)).toMatchObject({
      paidOn: null,
      vatBaseCents: null,
      vatRateBp: 2000,
      notes: "Note",
    })
  })

  it("refuses moving the issue date to another month", async () => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission)

    const result = await updateInvoice(id, { issuedOn: isoDayToDate("2027-02-01") }, null, NOW)

    expect(result).toEqual({ ok: false, error: { code: "number_month_mismatch" } })
  })

  it("refuses a payment date before the stored issue date", async () => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission)

    const result = await updateInvoice(id, { paidOn: isoDayToDate("2027-01-30") }, null, NOW)

    expect(result).toEqual({ ok: false, error: { code: "paid_before_issue" } })
  })

  it("accepts a payment dated today in Paris", async () => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission)
    const patch = { paidOn: isoDayToDate("2027-02-15") }

    const result = await updateInvoice(id, patch, null, PARIS_MIDNIGHT_PASSED)

    expect(result).toEqual({ ok: true, value: { id, file: null } })
  })

  it("refuses a payment dated tomorrow and removes the new PDF", async () => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission)
    const before = await storedInvoice(id)
    const patch = { paidOn: isoDayToDate("2027-02-16") }

    const result = await updateInvoice(id, patch, pdf(), PARIS_MIDNIGHT_PASSED)

    expect(result).toEqual({ ok: false, error: { code: "paid_in_future" } })
    expect(await storedInvoice(id)).toEqual(before)
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  const refusals: readonly {
    title: string
    patch: InvoiceUpdateInput
    code: string
  }[] = [
    {
      title: "removing the VAT rate under a base",
      patch: { vatRateBp: null },
      code: "vat_base_without_rate",
    },
    {
      title: "a reverse charge under a base",
      patch: { vatRateBp: 0 },
      code: "vat_base_without_rate",
    },
    {
      title: "a quantity below the taxable base",
      patch: { quantity: 8 },
      code: "vat_base_exceeds_total",
    },
    {
      title: "a unit change without a quantity",
      patch: { unit: "HEURE" },
      code: "quantity_required",
    },
    {
      title: "an issue date before the service month",
      patch: { number: "F202612-1", issuedOn: isoDayToDate("2026-12-31") },
      code: "issued_before_month",
    },
    { title: "a malformed number", patch: { number: "INV-2" }, code: "number_invalid" },
    { title: "a number already taken", patch: { number: "F202701-2" }, code: "number_taken" },
  ]

  it.each(refusals)("refuses $title and removes the new PDF", async ({ patch, code }) => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission, { vatBaseCents: 500_000 })
    await seedMissionInvoice(mission, { number: "F202701-2", month: isoDayToDate("2026-12-01") })
    const before = await storedInvoice(id)

    const result = await updateInvoice(id, patch, pdf(), NOW)

    expect(result).toEqual({ ok: false, error: { code } })
    expect(await storedInvoice(id)).toEqual(before)
    expect(uploadedKeys()).toHaveLength(1)
    expect(deletedKeys()).toEqual(uploadedKeys())
  })

  it("accepts a unit change that carries its quantity", async () => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission)

    await updateInvoice(id, { unit: "HEURE", quantity: 30.25 }, null, NOW)

    expect(await storedInvoice(id)).toMatchObject({ unit: "HEURE", quantity: 30.25 })
  })

  it("answers not_found for an unknown invoice without depositing the file", async () => {
    const result = await updateInvoice(invoiceIdSchema.parse(UNKNOWN_ID), {}, pdf(), NOW)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect(uploadedKeys()).toEqual([])
  })

  it("answers not_found for an invoice deleted while the update was waiting for the lock", async () => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission)
    const held = await holdWrite(async (tx) => {
      await lockRow(tx, "Opportunity", mission.opportunityId)
      await tx.invoice.delete({ where: { id } })
    })

    const result = await held.resolveAfterCommit(updateInvoice(id, { notes: "Note" }, null, NOW))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("keeps its contractor when the phase contractor changes", async () => {
    const mission = await seedMission()
    const id = await seedMissionInvoice(mission)
    await updateMissionPhase(mission.phaseId, { contractorId: mission.acme })

    await updateInvoice(id, { notes: "Note" }, null, NOW)

    expect((await storedInvoice(id)).contractorId).toBe(mission.globex)
  })

  it("keeps the stored PDF when no file is sent", async () => {
    const mission = await seedMission()
    const id = await seedStoredPdfInvoice(mission)

    await updateInvoice(id, { notes: "Note" }, null, NOW)

    expect((await storedInvoice(id)).fileKey).toBe(PREVIOUS_KEY)
    expect(adminR2.send).not.toHaveBeenCalled()
  })

  it("replaces the PDF and removes the previous object", async () => {
    const mission = await seedMission()
    const id = await seedStoredPdfInvoice(mission)

    const result = await updateInvoice(id, {}, pdf("new.pdf"), NOW)

    const stored = await storedInvoice(id)
    expect(result).toEqual({
      ok: true,
      value: { id, file: { fileKey: stored.fileKey, previousFileKey: PREVIOUS_KEY } },
    })
    expect(stored.fileKey).toMatch(INVOICES_KEY)
    expect(stored.fileName).toBe("new.pdf")
    expect(uploadedKeys()).toEqual([stored.fileKey])
    expect(deletedKeys()).toEqual([PREVIOUS_KEY])
  })
})

describe("deleteInvoice", () => {
  it("keeps the invoice when its report is deleted", async () => {
    const mission = await seedMission()
    await createInvoice(createInput(mission), null, NOW)

    await deleteActivityReport(mission.reportId)

    expect(await prisma.invoice.findFirstOrThrow()).toMatchObject({
      opportunityId: mission.opportunityId,
      phaseId: mission.phaseId,
      month: isoDayToDate("2027-01-01"),
      quantity: 19.5,
    })
  })

  it("deletes the invoice and its PDF", async () => {
    const mission = await seedMission()
    const id = await seedStoredPdfInvoice(mission)

    const result = await deleteInvoice(id)

    expect(result).toEqual({ ok: true, value: { removedFile: PREVIOUS_KEY } })
    expect(await prisma.invoice.count()).toBe(0)
    expect(deletedKeys()).toEqual([PREVIOUS_KEY])
  })

  it("answers not_found for an unknown invoice", async () => {
    const result = await deleteInvoice(invoiceIdSchema.parse(UNKNOWN_ID))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect(adminR2.send).not.toHaveBeenCalled()
  })
})
