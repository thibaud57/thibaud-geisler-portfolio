import { toast } from "sonner"
import { describe, expect, it, vi } from "vitest"

import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"
import { devCardIdSchema, devFindingIdSchema, devProjectIdSchema } from "@/lib/ids"
import { createFindingCardAction } from "@/server/actions/dev-audits"

import { createCardFromFinding } from "./create-finding-card"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/server/actions/dev-audits", () => ({ createFindingCardAction: vi.fn() }))

const finding = {
  id: devFindingIdSchema.parse("f1"),
  project: { id: devProjectIdSchema.parse("d1"), name: "Agent de veille" },
}

const created = {
  ok: true,
  value: { cardId: devCardIdSchema.parse("c1"), number: 12 },
} as const

describe("createCardFromFinding", () => {
  it("names the new card, its project and its column", async () => {
    vi.mocked(createFindingCardAction).mockResolvedValue(created)

    await createCardFromFinding(finding)

    expect(toast.success).toHaveBeenCalledWith("Carte créée", {
      description: "C-12 · Agent de veille · Backlog",
    })
  })

  it.each([
    {
      outcome: () => Promise.resolve({ ok: false, message: "Ce constat n'existe plus" }),
      said: "Ce constat n'existe plus",
    },
    { outcome: () => Promise.reject(new Error("réseau coupé")), said: GENERIC_ERROR_TOAST },
  ])("says $said when no card comes back", async ({ outcome, said }) => {
    vi.mocked(createFindingCardAction).mockImplementation(outcome as typeof createFindingCardAction)

    await createCardFromFinding(finding)

    expect(toast.error).toHaveBeenCalledWith(said)
  })

  it("sends a single request while one is already pending", async () => {
    vi.mocked(createFindingCardAction).mockResolvedValue(created)

    await Promise.all([createCardFromFinding(finding), createCardFromFinding(finding)])

    expect(createFindingCardAction).toHaveBeenCalledTimes(1)
  })
})
