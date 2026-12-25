import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { PageRecordProvider } from "@/components/features/admin/detail/page-record"
import { TooltipProvider } from "@/components/ui/tooltip"
import { devAuditIdSchema, devProjectIdSchema } from "@/lib/ids"
import { relaunchAuditAction } from "@/server/actions/dev-audits"
import type { SyncedDevAudit } from "@/server/dev/dev-runs"
import type { AuditPageData } from "@/server/queries/dev-audits"

import { AuditPage } from "./AuditPage"

const push = vi.hoisted(() => vi.fn())
const openThread = vi.hoisted(() => vi.fn())

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/admin/dev/audits/a1",
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/server/actions/dev-audits", () => ({
  createFindingCardAction: vi.fn(),
  deleteFindingAction: vi.fn(),
  relaunchAuditAction: vi.fn(),
  updateFindingAction: vi.fn(),
}))
vi.mock("@/server/actions/agent-jobs", () => ({ stopJobRun: vi.fn() }))
vi.mock("@/components/features/admin/agents/ActiveRunsProvider", () => ({
  useActiveRuns: () => ({ refresh: vi.fn() }),
}))
vi.mock("@/components/features/admin/agents/AgentPanelProvider", () => ({
  useDevRunThread: () => ({ open: openThread }),
  useJobThread: vi.fn(),
}))

const audit: AuditPageData = {
  id: devAuditIdSchema.parse("a1"),
  runId: "run-1",
  project: { id: devProjectIdSchema.parse("d1"), name: "Agent de veille" },
  kind: "DEPOT",
  status: "DONE",
  failureReason: null,
  runCreatedAt: new Date("2027-01-04T09:00:00Z"),
  startedAt: null,
  finishedAt: null,
  findings: [],
}

const renderPage = (page: Partial<SyncedDevAudit> = {}) =>
  render(
    <PageRecordProvider>
      <TooltipProvider>
        <AuditPage audit={audit} runKept tasks={null} {...page} />
      </TooltipProvider>
    </PageRecordProvider>,
  )

describe("AuditPage", () => {
  it("offers to stop a running audit, naming it, and not to relaunch it", async () => {
    const user = userEvent.setup()
    renderPage({ audit: { ...audit, status: "RUNNING" } })

    await user.click(screen.getByRole("button", { name: "Arrêter le run" }))

    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "Arrêter le run de « Audit · Agent de veille » ?",
    )
    expect(screen.queryByRole("button", { name: "Relancer", hidden: true })).not.toBeInTheDocument()
  })

  it("opens the page of the audit that a relaunch created", async () => {
    vi.mocked(relaunchAuditAction).mockResolvedValue({
      ok: true,
      value: { id: devAuditIdSchema.parse("a2"), runId: "run-2" },
    })
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole("button", { name: "Relancer" }))

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/admin/dev/audits/a2")
    })
  })

  it("stays on the audit when the relaunch is refused", async () => {
    vi.mocked(relaunchAuditAction).mockResolvedValue({ ok: false, message: "Refusé" })
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole("button", { name: "Relancer" }))

    await waitFor(() => {
      expect(relaunchAuditAction).toHaveBeenCalled()
    })
    expect(push).not.toHaveBeenCalled()
  })

  it("opens the thread of its run from the badge", async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole("button", { name: "Ouvrir le fil du run : Terminé" }))

    expect(openThread).toHaveBeenCalledWith(
      expect.objectContaining({ runId: "run-1", name: "Audit · Agent de veille" }),
    )
  })

  it("shows a purged run by a badge that opens nothing", () => {
    renderPage({ runKept: false })

    expect(screen.getByText("Terminé")).toBeVisible()
    expect(screen.queryByRole("button", { name: /Ouvrir le fil/ })).not.toBeInTheDocument()
  })

  it.each([
    { tasks: null, shown: false },
    { tasks: [{ label: "Lire le dépôt", state: "done", durationMs: null }], shown: true },
  ] as const)("shows the progress only with a task list ($shown)", ({ tasks, shown }) => {
    renderPage({ tasks })

    expect(screen.queryByText("Avancement") !== null).toBe(shown)
  })
})
