import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  devAuditIdSchema,
  devCardIdSchema,
  devFindingIdSchema,
  devProjectIdSchema,
} from "@/lib/ids"
import { updateFindingAction } from "@/server/actions/dev-audits"
import type { FindingRow } from "@/server/queries/dev-audits"

import { FindingFormDialog } from "./FindingFormDialog"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/server/actions/dev-audits", () => ({ updateFindingAction: vi.fn() }))

const finding: FindingRow = {
  id: devFindingIdSchema.parse("f1"),
  severity: "HAUTE",
  category: "QUALITY",
  title: "Flux sans reprise",
  detail: "Une coupure perd la collecte.",
  path: "src/feed.ts",
  line: 42,
  page: null,
  state: "OUVERT",
  shownState: "OUVERT",
  card: null,
  audit: {
    id: devAuditIdSchema.parse("a1"),
    kind: "DEPOT",
    runCreatedAt: new Date("2027-01-04T09:00:00Z"),
  },
  project: { id: devProjectIdSchema.parse("d1"), name: "Agent de veille" },
  version: "2027-01-04T09:00:00.000Z",
}

const carded: FindingRow = {
  ...finding,
  shownState: "CARTE_CREEE",
  card: { id: devCardIdSchema.parse("c1"), number: 12 },
}

async function save(shown: FindingRow) {
  const user = userEvent.setup()
  render(<FindingFormDialog finding={shown} open onOpenChange={() => undefined} />)
  await user.click(screen.getByRole("button", { name: "Enregistrer" }))
  await waitFor(() => {
    expect(updateFindingAction).toHaveBeenCalled()
  })
  const [[, , formData] = []] = vi.mocked(updateFindingAction).mock.calls
  return Object.fromEntries(formData ?? [])
}

beforeEach(() => {
  vi.mocked(updateFindingAction).mockResolvedValue({ ok: null, errors: {}, message: null })
})

describe("FindingFormDialog", () => {
  it("submits the severity and the state of a finding without card", async () => {
    const sent = await save(finding)

    expect(sent).toMatchObject({ severity: "HAUTE", state: "OUVERT" })
  })

  it("shows the state of a carded finding and submits none", async () => {
    const sent = await save(carded)

    expect(sent).not.toHaveProperty("state")
    expect(screen.getByLabelText("État")).toHaveValue("Carte créée")
  })
})
