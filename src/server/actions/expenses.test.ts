import { describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/finances/expenses", () => ({
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
}))

import { getCurrentUser } from "@/lib/get-current-user"
import { createExpense, deleteExpense, updateExpense } from "@/server/finances/expenses"
import { fail } from "@/server/result"
import { form } from "@/testing/form-data"

import { createExpenseAction, deleteExpenseAction, updateExpenseAction } from "./expenses"
import { initialExpenseFormState } from "./expenses.types"

const expenseForm = (): FormData =>
  form({
    id: "expense-1",
    version: "2027-01-01T00:00:00.000Z",
    name: "Hébergement web",
    companyId: "company-1",
    usage: "PRO",
    category: "LOGICIEL",
    frequency: "MENSUEL",
    amountCents: "108",
  })

describe("expense actions", () => {
  it.each([
    ["createExpenseAction", () => createExpenseAction(initialExpenseFormState, expenseForm())],
    ["updateExpenseAction", () => updateExpenseAction(initialExpenseFormState, expenseForm())],
    ["deleteExpenseAction", () => deleteExpenseAction("expense-1")],
  ])("%s refuses without a session before any read", async (_name, act) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    await expect(act()).rejects.toThrow("unauthorized")

    expect(createExpense).not.toHaveBeenCalled()
    expect(updateExpense).not.toHaveBeenCalled()
    expect(deleteExpense).not.toHaveBeenCalled()
  })

  it("puts a domain refusal on its field", async () => {
    vi.mocked(createExpense).mockResolvedValue(fail({ code: "company_not_found" }))

    const state = await createExpenseAction(initialExpenseFormState, expenseForm())

    expect(state).toMatchObject({
      ok: false,
      message: "company_not_found",
      errors: { companyId: ["Cette entreprise n'existe plus, rechargez la page"] },
    })
  })

  it("answers record_stale when the expense changed since the form opened", async () => {
    vi.mocked(updateExpense).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await updateExpenseAction(initialExpenseFormState, expenseForm())

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
  })
})
