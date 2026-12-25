import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { devProjectIdSchema, devSpecSessionIdSchema } from "@/lib/ids"
import { launchSpecSessionAction } from "@/server/actions/dev-spec-sessions"

import { OpeningSpecSessionDialog } from "./OpeningSpecSessionDialog"

const { push } = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/server/actions/dev-spec-sessions", () => ({ launchSpecSessionAction: vi.fn() }))
vi.mock("@/components/features/admin/agents/ActiveRunsProvider", () => ({
  useActiveRuns: () => ({ refresh: vi.fn() }),
}))

const projectOptions = [{ value: devProjectIdSchema.parse("d1"), label: "Agent de veille" }]

describe("OpeningSpecSessionDialog", () => {
  it("opens the page of the session it launched", async () => {
    vi.mocked(launchSpecSessionAction).mockResolvedValue({
      ok: true,
      errors: {},
      message: null,
      id: devSpecSessionIdSchema.parse("s1"),
    })
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json({ ok: false, reason: "no_brainstorm" })),
    )
    const user = userEvent.setup()
    render(<OpeningSpecSessionDialog projectOptions={projectOptions} preset={null} />)
    await user.click(screen.getByRole("button", { name: "Nouvelle session" }))

    await user.click(screen.getByRole("button", { name: "Lancer la session" }))

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/admin/dev/specs/s1")
    })
  })
})
