import { render, screen, waitFor } from "@testing-library/react"
import userEvent, { type UserEvent } from "@testing-library/user-event"
import { toast } from "sonner"
import { describe, expect, it, vi } from "vitest"

import { devAuditIdSchema } from "@/lib/ids"
import { launchAuditAction } from "@/server/actions/dev-audits"
import type { DevAuditLaunchState } from "@/server/actions/dev-audits.types"

import { LaunchAuditDialog } from "./LaunchAuditDialog"

const push = vi.hoisted(() => vi.fn())

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
vi.mock("@/server/actions/dev-audits", () => ({ launchAuditAction: vi.fn() }))
vi.mock("@/components/features/admin/agents/ActiveRunsProvider", () => ({
  useActiveRuns: () => ({ refresh: vi.fn() }),
}))

const projectOptions = [
  { value: "d1", label: "Agent de veille", secondary: "acme/agent-veille" },
  { value: "d2", label: "Tri des factures", secondary: "acme/tri-factures" },
]

const REFUSAL = "Un audit est déjà en cours sur ce projet."

const refused: DevAuditLaunchState = {
  ok: false,
  errors: { projectId: [REFUSAL] },
  message: null,
}

const launched: DevAuditLaunchState = {
  ok: true,
  errors: {},
  message: null,
  id: devAuditIdSchema.parse("a1"),
  runId: "run-1",
}

const sentKeys = () =>
  vi.mocked(launchAuditAction).mock.calls.map(([, formData]) => formData.get("idempotencyKey"))

async function openDialog(user: UserEvent) {
  await user.click(screen.getByRole("button", { name: "Lancer un audit" }))
}

async function chooseProject(user: UserEvent, name: RegExp) {
  await user.click(screen.getByLabelText("Projet"))
  await user.click(await screen.findByRole("option", { name }))
}

async function submit(user: UserEvent) {
  const calls = vi.mocked(launchAuditAction).mock.calls.length
  await user.click(screen.getByRole("button", { name: "Lancer" }))
  await waitFor(() => {
    expect(launchAuditAction).toHaveBeenCalledTimes(calls + 1)
  })
}

describe("LaunchAuditDialog", () => {
  it("keeps one key per project until its launch succeeds", async () => {
    vi.mocked(launchAuditAction).mockResolvedValue(refused)
    const user = userEvent.setup()
    render(<LaunchAuditDialog projectOptions={projectOptions} />)
    await openDialog(user)

    await submit(user)
    await submit(user)
    await chooseProject(user, /Tri des factures/)
    await submit(user)

    const [first, replayed, other] = sentKeys()
    expect(replayed).toBe(first)
    expect(other).not.toBe(first)
  })

  it("drops the refusal once the project changes", async () => {
    vi.mocked(launchAuditAction).mockResolvedValue(refused)
    const user = userEvent.setup()
    render(<LaunchAuditDialog projectOptions={projectOptions} />)
    await openDialog(user)
    await submit(user)
    await screen.findByText(REFUSAL)

    await chooseProject(user, /Tri des factures/)

    expect(screen.queryByText(REFUSAL)).not.toBeInTheDocument()
  })

  it("opens the audit it launched and names it, under a new key the next time", async () => {
    vi.mocked(launchAuditAction).mockResolvedValue(launched)
    const user = userEvent.setup()
    render(<LaunchAuditDialog projectOptions={projectOptions} />)
    await openDialog(user)

    await submit(user)
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/admin/dev/audits/a1")
    })
    await openDialog(user)
    await submit(user)

    const [first, next] = sentKeys()
    expect(next).not.toBe(first)
    expect(toast.success).toHaveBeenCalledWith("Audit lancé", {
      description: "Audit du dépôt · Agent de veille",
    })
  })
})
