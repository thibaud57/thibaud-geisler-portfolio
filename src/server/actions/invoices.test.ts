import { describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/comptabilite/invoices", () => ({
  createInvoice: vi.fn(),
  updateInvoice: vi.fn(),
  deleteInvoice: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"
import { createInvoice, deleteInvoice, updateInvoice } from "@/server/comptabilite/invoices"
import { fail } from "@/server/result"
import { form } from "@/testing/form-data"

import { createInvoiceAction, deleteInvoiceAction, updateInvoiceAction } from "./invoices"
import { initialInvoiceFormState } from "./invoices.types"

const invoiceForm = (overrides: Record<string, string> = {}): FormData =>
  form({
    id: "invoice-1",
    version: "2027-01-01T00:00:00.000Z",
    activityReportId: "report-1",
    number: "F202701-1",
    issuedOn: "2027-01-31",
    paidOn: "",
    unit: "JOUR",
    quantity: "19,5",
    dailyRate: "600",
    vatRateBp: "20",
    vatBaseCents: "",
    notes: "",
    ...overrides,
  })

describe("invoice actions", () => {
  it.each([
    ["createInvoiceAction", () => createInvoiceAction(initialInvoiceFormState, invoiceForm())],
    ["updateInvoiceAction", () => updateInvoiceAction(initialInvoiceFormState, invoiceForm())],
    ["deleteInvoiceAction", () => deleteInvoiceAction("invoice-1")],
  ])("%s refuses without a session before reaching the domain", async (_name, act) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    await expect(act()).rejects.toThrow("unauthorized")

    expect(createInvoice).not.toHaveBeenCalled()
    expect(updateInvoice).not.toHaveBeenCalled()
    expect(deleteInvoice).not.toHaveBeenCalled()
  })

  it.each([
    ["invoice_exists", "activityReportId"],
    ["number_taken", "number"],
    ["number_invalid", "number"],
    ["number_month_mismatch", "number"],
    ["quantity_required", "quantity"],
    ["vat_base_without_rate", "vatBaseCents"],
    ["vat_base_exceeds_total", "vatBaseCents"],
    ["issued_before_month", "issuedOn"],
    ["paid_before_issue", "paidOn"],
    ["paid_in_future", "paidOn"],
    ["file_empty", "file"],
    ["file_type_mismatch", "file"],
  ] as const)("shows %s on the %s field and keeps the caches", async (code, field) => {
    vi.mocked(createInvoice).mockResolvedValue(fail({ code }))

    const state = await createInvoiceAction(initialInvoiceFormState, invoiceForm())

    expect(state).toMatchObject({ ok: false, message: null })
    expect(Object.keys(state.errors)).toEqual([field])
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("announces the PDF as the only accepted format", async () => {
    vi.mocked(createInvoice).mockResolvedValue(fail({ code: "file_type_not_allowed" }))

    const state = await createInvoiceAction(initialInvoiceFormState, invoiceForm())

    expect(state.errors.file).toEqual(["Formats acceptés : PDF"])
  })

  it("reports an unreadable id as a missing invoice and realigns the screens", async () => {
    const state = await updateInvoiceAction(initialInvoiceFormState, invoiceForm({ id: "" }))

    expect(state).toMatchObject({ ok: false, message: "invoice_not_found" })
    expect(updateInvoice).not.toHaveBeenCalled()
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })
})
