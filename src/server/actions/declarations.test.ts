import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/comptabilite/declarations", () => ({
  saveUrssafDeclaration: vi.fn(),
  saveVatDeclaration: vi.fn(),
  clearUrssafDeclaration: vi.fn(),
  clearVatDeclaration: vi.fn(),
}))

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { isoDayToDate } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { vatDeclarationIdSchema } from "@/lib/ids"
import {
  clearUrssafDeclaration,
  clearVatDeclaration,
  saveUrssafDeclaration,
  saveVatDeclaration,
} from "@/server/comptabilite/declarations"
import { fail, ok } from "@/server/result"
import { form } from "@/testing/form-data"
import { objectMatch } from "@/testing/matchers"

import {
  clearUrssafDeclarationAction,
  clearVatDeclarationAction,
  saveUrssafDeclarationAction,
  saveVatDeclarationAction,
} from "./declarations"
import { initialDeclarationFormState } from "./declarations.types"

const VERSION = "2027-03-01T00:00:00.000Z"
const FEBRUARY = "2027-02-01"

const declarationForm = (overrides: Record<string, string> = {}): FormData =>
  form({
    declaredOn: "2027-03-20",
    debitedOn: "",
    dueOn: "",
    otherDeductibleCents: "",
    depositCents: "",
    notes: "",
    ...overrides,
  })

const saveUrssaf = (formData = declarationForm(), month = FEBRUARY) =>
  saveUrssafDeclarationAction(month, initialDeclarationFormState, formData)

const saveVat = (formData = declarationForm(), kind = "CA3_MENSUELLE", start = FEBRUARY) =>
  saveVatDeclarationAction(kind, start, initialDeclarationFormState, formData)

beforeEach(() => {
  vi.mocked(saveVatDeclaration).mockResolvedValue(
    ok({ id: vatDeclarationIdSchema.parse("vat-1"), file: null }),
  )
})

describe("declaration actions", () => {
  it.each([
    ["saveUrssafDeclarationAction", () => saveUrssaf()],
    ["saveVatDeclarationAction", () => saveVat()],
    ["clearUrssafDeclarationAction", () => clearUrssafDeclarationAction(FEBRUARY)],
    ["clearVatDeclarationAction", () => clearVatDeclarationAction("CA12", "2027-01-01")],
  ])("%s refuses without a session before reaching the domain", async (_name, act) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    await expect(act()).rejects.toThrow("unauthorized")

    expect(saveUrssafDeclaration).not.toHaveBeenCalled()
    expect(saveVatDeclaration).not.toHaveBeenCalled()
    expect(clearUrssafDeclaration).not.toHaveBeenCalled()
    expect(clearVatDeclaration).not.toHaveBeenCalled()
  })

  it.each([
    ["the version of the opened record", { version: VERSION }, VERSION],
    ["no record when the form carries no version", {}, null],
  ])("hands the period and %s to the domain", async (_case, version, expectedVersion) => {
    await saveVat(declarationForm({ ...version, otherDeductibleCents: "200" }))

    expect(saveVatDeclaration).toHaveBeenCalledWith(
      "CA3_MENSUELLE",
      isoDayToDate(FEBRUARY),
      objectMatch({ declaredOn: isoDayToDate("2027-03-20"), otherDeductibleCents: 20000 }),
      null,
      objectMatch({ expectedVersion }),
    )
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it.each([
    ["deposit_required", "depositCents"],
    ["deposit_not_allowed", "depositCents"],
    ["deductible_not_allowed", "otherDeductibleCents"],
    ["debit_without_declaration", "debitedOn"],
    ["file_too_large", "file"],
    ["file_type_not_allowed", "file"],
  ] as const)("shows %s on the %s field and keeps the caches", async (code, field) => {
    vi.mocked(saveVatDeclaration).mockResolvedValue(fail({ code }))

    const state = await saveVat()

    expect(state).toMatchObject({ ok: false, message: null })
    expect(Object.keys(state.errors)).toEqual([field])
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("keeps the entry on a stale record", async () => {
    vi.mocked(saveUrssafDeclaration).mockResolvedValue(fail({ code: "stale" }))

    const state = await saveUrssaf(declarationForm({ version: VERSION, notes: "Saisie" }))

    expect(state).toMatchObject({
      ok: false,
      message: "record_stale",
      values: { notes: "Saisie" },
    })
  })

  it.each([
    ["an unreadable month", () => saveUrssaf(declarationForm(), "2027-02-31")],
    ["an unknown kind", () => saveVat(declarationForm(), "CA4")],
    ["an unreadable start", () => saveVat(declarationForm(), "CA12", "2027")],
  ])("reports %s as a missing period and realigns the screens", async (_case, act) => {
    const state = await act()

    expect(state).toMatchObject({ ok: false, message: "period_not_found" })
    expect(saveUrssafDeclaration).not.toHaveBeenCalled()
    expect(saveVatDeclaration).not.toHaveBeenCalled()
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("clears the period named by its kind and its start", async () => {
    vi.mocked(clearVatDeclaration).mockResolvedValue(ok({ removedFile: null }))

    const state = await clearVatDeclarationAction("CA12", "2027-01-01")

    expect(state).toEqual({ ok: true, message: null })
    expect(clearVatDeclaration).toHaveBeenCalledWith("CA12", isoDayToDate("2027-01-01"))
  })
})
