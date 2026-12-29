import { describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/finances/bank-accounts", () => ({
  createBankAccount: vi.fn(),
  updateBankAccount: vi.fn(),
  deleteBankAccount: vi.fn(),
}))

import { getCurrentUser } from "@/lib/get-current-user"
import {
  createBankAccount,
  deleteBankAccount,
  updateBankAccount,
} from "@/server/finances/bank-accounts"
import { fail } from "@/server/result"
import { form } from "@/testing/form-data"

import {
  createBankAccountAction,
  deleteBankAccountAction,
  updateBankAccountAction,
} from "./bank-accounts"
import { initialBankAccountFormState } from "./bank-accounts.types"

const accountForm = (): FormData =>
  form({
    id: "account-1",
    version: "2027-01-01T00:00:00.000Z",
    name: "Compte courant",
    companyId: "company-1",
    kind: "PERSO",
    balanceCents: "5600",
    balanceOn: "2026-09-10",
  })

describe("bank account actions", () => {
  it.each([
    [
      "createBankAccountAction",
      () => createBankAccountAction(initialBankAccountFormState, accountForm()),
    ],
    [
      "updateBankAccountAction",
      () => updateBankAccountAction(initialBankAccountFormState, accountForm()),
    ],
    ["deleteBankAccountAction", () => deleteBankAccountAction("account-1")],
  ])("%s refuses without a session before any read", async (_name, act) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    await expect(act()).rejects.toThrow("unauthorized")

    expect(createBankAccount).not.toHaveBeenCalled()
    expect(updateBankAccount).not.toHaveBeenCalled()
    expect(deleteBankAccount).not.toHaveBeenCalled()
  })

  it("puts a domain refusal on its field", async () => {
    vi.mocked(createBankAccount).mockResolvedValue(fail({ code: "company_not_found" }))

    const state = await createBankAccountAction(initialBankAccountFormState, accountForm())

    expect(state).toMatchObject({
      ok: false,
      message: "company_not_found",
      errors: { companyId: ["Cette entreprise n'existe plus, rechargez la page"] },
    })
  })

  it("answers record_stale when the account changed since the form opened", async () => {
    vi.mocked(updateBankAccount).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await updateBankAccountAction(initialBankAccountFormState, accountForm())

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
  })
})
