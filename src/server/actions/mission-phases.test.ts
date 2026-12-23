import { describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/missions/phase-with-document", () => ({ savePhaseWithDocument: vi.fn() }))
vi.mock("@/server/missions/phases", () => ({ deleteMissionPhase: vi.fn() }))

import { revalidatePath } from "next/cache"

import { savePhaseWithDocument } from "@/server/missions/phase-with-document"
import { deleteMissionPhase } from "@/server/missions/phases"
import { fail } from "@/server/result"

import { deleteMissionPhaseAction, updateMissionPhaseAction } from "./mission-phases"
import { initialPhaseFormState } from "./mission-phases.types"

const VERSION = "2026-01-01T00:00:00.000Z"

function buildFormData(): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries({
    version: VERSION,
    label: "BDC T2",
    contractorId: "globex",
    startDate: "2027-04-01",
    endDate: "2027-06-30",
    dailyRate: "620",
    soldDays: "60",
    documentMode: "none",
  })) {
    data.set(key, value)
  }
  return data
}

describe("updateMissionPhaseAction", () => {
  it("flags both dates when activity reports exist outside the period", async () => {
    vi.mocked(savePhaseWithDocument).mockResolvedValue(
      fail({ code: "activity_reports_outside_period" }),
    )

    const state = await updateMissionPhaseAction("phase-1", initialPhaseFormState, buildFormData())

    expect(state).toMatchObject({
      ok: false,
      errors: {
        startDate: ["Des CRA existent hors de cette période"],
        endDate: ["Des CRA existent hors de cette période"],
      },
    })
  })

  it("revalidates the admin layout when the phase is refused", async () => {
    vi.mocked(savePhaseWithDocument).mockResolvedValue(fail({ code: "phase_overlap" }))

    await updateMissionPhaseAction("phase-1", initialPhaseFormState, buildFormData())

    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout")
  })

  it("revalidates the admin layout when the save ends stale", async () => {
    vi.mocked(savePhaseWithDocument).mockResolvedValue(fail({ code: "stale" }))

    const state = await updateMissionPhaseAction("phase-1", initialPhaseFormState, buildFormData())

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout")
  })
})

describe("deleteMissionPhaseAction", () => {
  it("maps an invoiced phase to its own refusal", async () => {
    vi.mocked(deleteMissionPhase).mockResolvedValue(fail({ code: "has_invoices" }))

    const state = await deleteMissionPhaseAction("phase-1")

    expect(state).toEqual({ ok: false, message: "has_invoices" })
  })
})
