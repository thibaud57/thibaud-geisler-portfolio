import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { devProjectIdSchema } from "@/lib/ids"
import { createDevCardAction, updateDevCardAction } from "@/server/actions/dev-cards"
import { devCardRow } from "@/testing/dev-cards"

import { DevCardFormDialog } from "./DevCardFormDialog"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/server/actions/dev-cards", () => ({
  createDevCardAction: vi.fn(),
  updateDevCardAction: vi.fn(),
}))

const PROJECT_ID = devProjectIdSchema.parse("d1")

const card = devCardRow({
  number: 22,
  title: "Alerte quand une source tombe",
  priority: "HAUTE",
  status: "EN_COURS",
  subproject: "alertes/01-schema",
})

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

describe("DevCardFormDialog opened from a project", () => {
  it("creates the card on that project without choosing it", async () => {
    vi.mocked(createDevCardAction).mockResolvedValue({ ok: false, errors: {}, message: null })
    const user = userEvent.setup()
    render(
      <DevCardFormDialog
        card={null}
        open
        projectOptions={projectOptions}
        defaultProjectId={PROJECT_ID}
      />,
    )

    expect(screen.getByRole("combobox", { name: "Projet" })).toHaveTextContent("Agent de veille")

    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    await waitFor(() => {
      expect(vi.mocked(createDevCardAction).mock.calls[0]?.[1].get("projectId")).toBe(PROJECT_ID)
    })
  })
})
