import { describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/server/assets/buckets", () => ({ putAsset: vi.fn(), deleteAssetObject: vi.fn() }))
vi.mock("@/server/comptabilite/purchases", () => ({
  createPurchase: vi.fn(),
  updatePurchase: vi.fn(),
  deletePurchase: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"
import { VAT_REQUIRED_MESSAGE, VAT_TOO_HIGH_MESSAGE } from "@/lib/schemas/purchase"
import * as purchaseWrites from "@/server/comptabilite/purchases"
import { fail } from "@/server/result"
import { form } from "@/testing/form-data"

import { createPurchaseAction, deletePurchaseAction, updatePurchaseAction } from "./purchases"
import { initialPurchaseFormState } from "./purchases.types"

const { createPurchase, updatePurchase, deletePurchase } = purchaseWrites

const purchaseForm = (): FormData =>
  form({
    id: "purchase-1",
    version: "2027-01-01T00:00:00.000Z",
    label: "Écran de bureau",
    supplier: "Acme Store",
    invoiceNumber: "AC-2027-001",
    category: "MATERIEL",
    vatKind: "FACTUREE",
    htCents: "100",
    vatCents: "20",
    professionalShare: "100",
    issuedOn: "2027-01-15",
    paidOn: "",
    notes: "",
    expenseId: "",
  })

describe("purchase actions", () => {
  it.each([
    [
      "createPurchaseAction",
      (data: FormData) => createPurchaseAction(initialPurchaseFormState, data),
    ],
    [
      "updatePurchaseAction",
      (data: FormData) => updatePurchaseAction(initialPurchaseFormState, data),
    ],
    ["deletePurchaseAction", () => deletePurchaseAction("purchase-1")],
  ])("%s requires a session before reading anything", async (_name, act) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))
    const data = purchaseForm()
    const read = vi.spyOn(data, "get")

    await expect(act(data)).rejects.toThrow("unauthorized")

    expect(read).not.toHaveBeenCalled()
    expect(createPurchase).not.toHaveBeenCalled()
    expect(updatePurchase).not.toHaveBeenCalled()
    expect(deletePurchase).not.toHaveBeenCalled()
  })

  it.each([
    ["invoice_taken", "invoiceNumber", "Cette facture est déjà enregistrée pour ce fournisseur"],
    ["vat_required", "vatCents", VAT_REQUIRED_MESSAGE],
    ["vat_not_allowed", "vatCents", "Seule une TVA facturée porte un montant"],
    ["vat_too_high", "vatCents", VAT_TOO_HIGH_MESSAGE],
    [
      "paid_in_future",
      "paidOn",
      "Le paiement ne peut pas être futur : saisissez sa date réelle ou videz le champ",
    ],
    ["expense_not_professional", "expenseId", "Choisissez une ligne du budget professionnelle"],
  ] as const)("puts %s on its field", async (code, field, message) => {
    vi.mocked(createPurchase).mockResolvedValue(fail({ code }))

    const state = await createPurchaseAction(initialPurchaseFormState, purchaseForm())

    expect(state).toMatchObject({ ok: false, message: null })
    expect(state.errors).toEqual({ [field]: [message] })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("hands the version of the form to the update", async () => {
    vi.mocked(updatePurchase).mockResolvedValue(fail({ code: "stale" }))

    await updatePurchaseAction(initialPurchaseFormState, purchaseForm())

    expect(updatePurchase).toHaveBeenLastCalledWith(
      "purchase-1",
      expect.anything(),
      null,
      expect.any(Date),
      "2027-01-01T00:00:00.000Z",
    )
  })

  it("reports a purchase deleted elsewhere on update and realigns the screens", async () => {
    vi.mocked(updatePurchase).mockResolvedValue(fail({ code: "not_found" }))

    const state = await updatePurchaseAction(initialPurchaseFormState, purchaseForm())

    expect(state).toMatchObject({ ok: false, message: "purchase_not_found" })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("treats an already deleted purchase as deleted and realigns the screens", async () => {
    vi.mocked(deletePurchase).mockResolvedValue(fail({ code: "not_found" }))

    const state = await deletePurchaseAction("purchase-1")

    expect(state).toEqual({ ok: true, message: null })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("puts a refused file on its field", async () => {
    vi.mocked(createPurchase).mockResolvedValue(fail({ code: "file_type_not_allowed" }))

    const state = await createPurchaseAction(initialPurchaseFormState, purchaseForm())

    expect(Object.keys(state.errors)).toEqual(["file"])
  })
})
