import { revalidatePath } from "next/cache"
import { describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/finances/forecast", () => ({
  saveForecastAdjustment: vi.fn(),
  deleteForecastAdjustment: vi.fn(),
  createForecastScenario: vi.fn(),
  updateForecastScenario: vi.fn(),
  deleteForecastScenario: vi.fn(),
}))

import { getCurrentUser } from "@/lib/get-current-user"
import {
  createForecastScenario,
  deleteForecastAdjustment,
  deleteForecastScenario,
  saveForecastAdjustment,
  updateForecastScenario,
} from "@/server/finances/forecast"
import { fail } from "@/server/result"
import { form } from "@/testing/form-data"

import {
  createForecastScenarioAction,
  deleteForecastAdjustmentAction,
  deleteForecastScenarioAction,
  saveForecastAdjustmentAction,
  updateForecastScenarioAction,
} from "./forecast"
import {
  initialForecastAdjustmentFormState,
  initialForecastScenarioFormState,
} from "./forecast.types"

const adjustmentForm = (): FormData => form({ month: "2027-04-01", days: "12", dailyRate: "650" })

const scenarioForm = (): FormData =>
  form({
    id: "scenario-1",
    version: "2027-01-01T00:00:00.000Z",
    name: "Trois jours par semaine",
    daysPerWeek: "3",
    dailyRate: "600",
    workingDays: "218",
    leaveDays: "25",
  })

describe("forecast actions", () => {
  it.each([
    [
      "saveForecastAdjustmentAction",
      () => saveForecastAdjustmentAction(initialForecastAdjustmentFormState, adjustmentForm()),
    ],
    ["deleteForecastAdjustmentAction", () => deleteForecastAdjustmentAction("2027-04-01")],
    [
      "createForecastScenarioAction",
      () => createForecastScenarioAction(initialForecastScenarioFormState, scenarioForm()),
    ],
    [
      "updateForecastScenarioAction",
      () => updateForecastScenarioAction(initialForecastScenarioFormState, scenarioForm()),
    ],
    ["deleteForecastScenarioAction", () => deleteForecastScenarioAction("scenario-1")],
  ])("%s refuses without a session before any read", async (_name, act) => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    await expect(act()).rejects.toThrow("unauthorized")

    expect(saveForecastAdjustment).not.toHaveBeenCalled()
    expect(deleteForecastAdjustment).not.toHaveBeenCalled()
    expect(createForecastScenario).not.toHaveBeenCalled()
    expect(updateForecastScenario).not.toHaveBeenCalled()
    expect(deleteForecastScenario).not.toHaveBeenCalled()
  })

  it("puts a domain refusal on its field and refreshes the screen", async () => {
    vi.mocked(saveForecastAdjustment).mockResolvedValue(fail({ code: "month_not_adjustable" }))

    const state = await saveForecastAdjustmentAction(
      initialForecastAdjustmentFormState,
      adjustmentForm(),
    )

    expect(state).toMatchObject({
      ok: false,
      message: "month_not_adjustable",
      errors: { month: ["Ce mois ne s'ajuste plus."] },
    })
    expect(revalidatePath).toHaveBeenCalled()
  })
})
