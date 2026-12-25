import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { PageRecordProvider } from "@/components/features/admin/detail/page-record"
import { TooltipProvider } from "@/components/ui/tooltip"
import { devCardIdSchema, devProjectIdSchema } from "@/lib/ids"
import type { DevCardRow } from "@/server/queries/dev-cards"
import { devCardRow, devProjectOption } from "@/testing/dev-cards"

import { ProjectCardsCard } from "./ProjectCardsCard"

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/dev/projets/d1",
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/server/actions/agent-jobs", () => ({}))
vi.mock("@/server/actions/dev-cards", () => ({
  createDevCardAction: vi.fn(),
  setDevCardStatusAction: vi.fn(),
}))
vi.mock("@/server/actions/dev-card-runs", () => ({}))
vi.mock("@/server/actions/dev-spec-sessions", () => ({}))
vi.mock("@/components/features/admin/agents/ActiveRunsProvider", () => ({
  useActiveRuns: () => ({ refresh: vi.fn() }),
}))
vi.mock("@/components/features/admin/agents/AgentPanelProvider", () => ({
  useDevRunThread: () => ({ open: vi.fn(), close: vi.fn() }),
}))

const PROJECT_ID = devProjectIdSchema.parse("d1")

const card = (number: number, overrides: Partial<DevCardRow> = {}): DevCardRow =>
  devCardRow({
    id: devCardIdSchema.parse(`c${number}`),
    number,
    title: `Carte ${number}`,
    ...overrides,
  })

const cards = [
  card(1, { title: "Lecture des flux", updatedAt: new Date("2027-01-02T09:00:00Z") }),
  card(2, { title: "Envoi des alertes", type: "BUG", status: "PRET" }),
]

const projectOptions = [devProjectOption({ value: PROJECT_ID })]

function renderCard({
  shown = cards,
  archived = false,
}: { shown?: readonly DevCardRow[]; archived?: boolean } = {}) {
  const user = userEvent.setup()
  render(
    <PageRecordProvider>
      <TooltipProvider>
        <ProjectCardsCard
          project={{ id: PROJECT_ID, archived }}
          cards={shown}
          projectOptions={projectOptions}
        />
      </TooltipProvider>
    </PageRecordProvider>,
  )
  return user
}

const newCard = () => screen.queryByRole("button", { name: "Nouvelle carte" })

describe("ProjectCardsCard", () => {
  it("opens on the board, its cards not repeating the project", () => {
    renderCard()

    expect(screen.getByRole("tab", { name: "Board" })).toHaveAttribute("aria-selected", "true")
    expect(
      screen.getByRole("button", { name: "Lecture des flux, Moyenne, Feature, C-1" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Période" })).toBeInTheDocument()
  })

  it("lists the cards in a table, the last updated first, without a period", async () => {
    const user = renderCard()

    await user.click(screen.getByRole("tab", { name: "Table" }))

    expect(screen.getAllByRole("columnheader").map((head) => head.textContent)).toEqual([
      "Carte",
      "Type",
      "Priorité",
      "Statut",
      "PR",
    ])
    expect(
      screen.getAllByRole("row", { name: /^Voir le détail/ }).map((row) => row.ariaLabel),
    ).toEqual(["Voir le détail : Envoi des alertes", "Voir le détail : Lecture des flux"])
    expect(screen.queryByRole("combobox", { name: "Période" })).not.toBeInTheDocument()
  })

  it("keeps the focus on the view tab after switching, both ways", async () => {
    const user = renderCard()
    const tab = (name: string) => screen.getByRole("tab", { name })

    await user.click(tab("Table"))
    expect(tab("Table")).toHaveFocus()
    await user.keyboard("{ArrowRight}")
    await waitFor(() => {
      expect(tab("Board")).toHaveAttribute("aria-selected", "true")
    })
    expect(tab("Board")).toHaveFocus()
    await user.keyboard("{ArrowLeft}")
    await waitFor(() => {
      expect(tab("Table")).toHaveAttribute("aria-selected", "true")
    })
    expect(tab("Table")).toHaveFocus()
  })

  it("writes the pull request number in tabular figures, as the journal does", async () => {
    const user = renderCard({
      shown: [
        card(3, {
          pullRequest: {
            number: 12,
            url: "https://github.com/acme/agent-veille/pull/12",
            state: "OPEN",
          },
        }),
      ],
    })

    await user.click(screen.getByRole("tab", { name: "Table" }))

    expect(screen.getByRole("link", { name: /#12/ }).closest("td")).toHaveClass("tabular-nums")
  })

  it("searches a card by its number", async () => {
    const user = renderCard()

    await user.type(screen.getByRole("searchbox"), "C-2")

    expect(screen.queryByText("Lecture des flux")).not.toBeInTheDocument()
    expect(screen.getByText("Envoi des alertes")).toBeInTheDocument()
  })

  it("opens a new card on this project", async () => {
    const user = renderCard()

    await user.click(screen.getByRole("button", { name: "Nouvelle carte" }))

    expect(await screen.findByRole("combobox", { name: "Projet" })).toHaveTextContent(
      "Agent de veille",
    )
  })

  it("offers no new card on an archived project", () => {
    renderCard({ archived: true })

    expect(newCard()).not.toBeInTheDocument()
  })

  it("says how cards come without any", () => {
    renderCard({ shown: [] })

    expect(screen.getByText("Aucune carte")).toBeInTheDocument()
    expect(
      screen.getByText("Un découpage de feature en pose une par sub-project."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument()
    expect(newCard()).toBeInTheDocument()
  })
})
