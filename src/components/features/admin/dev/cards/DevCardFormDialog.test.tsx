import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { devCardIdSchema, devProjectIdSchema } from "@/lib/ids"
import { updateDevCardAction } from "@/server/actions/dev-cards"
import type { DevCardRow } from "@/server/queries/dev-cards"

import { DevCardFormDialog } from "./DevCardFormDialog"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/server/actions/dev-cards", () => ({
  createDevCardAction: vi.fn(),
  updateDevCardAction: vi.fn(),
}))

const PROJECT_ID = devProjectIdSchema.parse("d1")

const card: DevCardRow = {
  id: devCardIdSchema.parse("c1"),
  number: 22,
  title: "Alerte quand une source tombe",
  type: "FEATURE",
  priority: "HAUTE",
  status: "EN_COURS",
  origin: "ADMIN",
  subproject: "alertes/01-schema",
  specHref: null,
  planHref: null,
  sentryIssue: null,
  notes: null,
  project: { id: PROJECT_ID, name: "Agent de veille", repo: "acme/agent-veille" },
  run: null,
  tasks: null,
  session: null,
  launch: { kind: "none" },
  pullRequest: null,
  updatedAt: new Date("2027-01-04T09:00:00Z"),
  version: "2027-01-04T09:00:00.000Z",
}

const projectOptions = [
  { value: PROJECT_ID, label: "Agent de veille" },
  { value: "d2", label: "Tri des factures" },
]

async function renderRefusedForm() {
  const user = userEvent.setup()
  render(<DevCardFormDialog card={card} open projectOptions={projectOptions} />)
  await user.click(screen.getByRole("button", { name: "Enregistrer" }))
  await screen.findByRole("alert")
  return user
}

beforeEach(() => {
  vi.mocked(updateDevCardAction).mockImplementation(() =>
    Promise.resolve({ ok: false, errors: {}, message: "run_not_settled" }),
  )
})

describe("DevCardFormDialog on an engaged card", () => {
  it.each(["Spec et plan", "Issue Sentry"])("drops the refusal once %s changes", async (label) => {
    const user = await renderRefusedForm()

    await user.type(screen.getByLabelText(label), "2")

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("drops the refusal once the project changes", async () => {
    const user = await renderRefusedForm()

    await user.click(screen.getByLabelText("Projet"))
    await user.click(await screen.findByRole("option", { name: /Tri des factures/ }))

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("keeps the refusal when a field a run does not hold changes", async () => {
    const user = await renderRefusedForm()

    await user.type(screen.getByLabelText("Titre"), "2")

    expect(screen.getByRole("alert")).toBeInTheDocument()
  })

  it("shows the refusal again when the next save is refused too", async () => {
    const user = await renderRefusedForm()
    await user.type(screen.getByLabelText("Spec et plan"), "2")

    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    expect(await screen.findByRole("alert")).toBeInTheDocument()
  })
})
