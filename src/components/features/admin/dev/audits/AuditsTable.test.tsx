import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { TooltipProvider } from "@/components/ui/tooltip"
import { devAuditIdSchema, devProjectIdSchema } from "@/lib/ids"
import type { AuditRow } from "@/server/queries/dev-audits"

import { AuditsTable } from "./AuditsTable"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/server/actions/dev-audits", () => ({ deleteAuditAction: vi.fn() }))
vi.mock("@/components/features/admin/agents/AgentPanelProvider", () => ({
  useDevRunThread: () => ({ open: vi.fn() }),
}))

const failed: AuditRow = {
  id: devAuditIdSchema.parse("a1"),
  runId: "run-1",
  project: { id: devProjectIdSchema.parse("d1"), name: "Agent de veille" },
  kind: "DEPOT",
  status: "FAILED",
  failureReason: "scanner_failed",
  runCreatedAt: new Date("2027-01-04T09:00:00Z"),
  startedAt: null,
  finishedAt: null,
  findingCount: 0,
  openCount: 0,
  topSeverity: null,
  tasks: null,
}

describe("AuditsTable", () => {
  it("shows a failed audit by its badge alone, its reason being left to its page", () => {
    render(
      <TooltipProvider>
        <AuditsTable audits={[failed]} />
      </TooltipProvider>,
    )

    expect(screen.getByRole("button", { name: "Ouvrir le fil du run : Échec" })).toBeVisible()
    expect(screen.queryByText("Scanner d'audit en échec")).not.toBeInTheDocument()
  })
})
