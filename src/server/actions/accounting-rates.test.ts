import { describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/comptabilite/accounting-rates", () => ({
  createAccountingRate: vi.fn(),
  updateAccountingRate: vi.fn(),
  deleteAccountingRate: vi.fn(),
}))

import { getCurrentUser } from "@/lib/get-current-user"
import {
  createAccountingRate,
  deleteAccountingRate,
  updateAccountingRate,
} from "@/server/comptabilite/accounting-rates"
import { fail } from "@/server/result"
import { form } from "@/testing/form-data"

import {
  createAccountingRateAction,
  deleteAccountingRateAction,
  updateAccountingRateAction,
} from "./accounting-rates"
import { initialAccountingRateFormState } from "./accounting-rates.types"

const rateForm = (): FormData =>
  form({
    id: "rate-1",
    version: "2027-01-01T00:00:00.000Z",
    validFrom: "2027-01-01",
    contributionRateBp: "25,8",
    taxProvisionRateBp: "10",
  })

describe("accounting rate actions", () => {
  it.each([
    [
      "createAccountingRateAction",
      () => createAccountingRateAction(initialAccountingRateFormState, rateForm()),
    ],
    [
      "updateAccountingRateAction",
      () => updateAccountingRateAction(initialAccountingRateFormState, rateForm()),
    ],
    ["deleteAccountingRateAction", () => deleteAccountingRateAction("rate-1")],
  ])("%s refuses without a session before reaching the domain", async (_name, act) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    await expect(act()).rejects.toThrow("unauthorized")

    expect(createAccountingRate).not.toHaveBeenCalled()
    expect(updateAccountingRate).not.toHaveBeenCalled()
    expect(deleteAccountingRate).not.toHaveBeenCalled()
  })

  it("maps a taken effective date to the validFrom field", async () => {
    vi.mocked(createAccountingRate).mockResolvedValue(fail({ code: "rate_date_taken" }))

    const state = await createAccountingRateAction(initialAccountingRateFormState, rateForm())

    expect(state).toMatchObject({
      ok: false,
      message: null,
      errors: { validFrom: ["Un taux existe déjà à cette date d'effet"] },
    })
  })
})
