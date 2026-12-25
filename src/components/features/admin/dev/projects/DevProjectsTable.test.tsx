import { act, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { TooltipProvider } from "@/components/ui/tooltip"
import type { RepoProgress } from "@/lib/dev/project-facts"
import { devProjectIdSchema, type DevProjectId } from "@/lib/ids"

import { DevProjectsTable, type ListedDevProject } from "./DevProjectsTable"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/server/actions/dev-projects", () => ({ deleteDevProjectAction: vi.fn() }))

const project = (name: string, overrides: Partial<ListedDevProject> = {}): ListedDevProject => ({
  id: devProjectIdSchema.parse(name),
  name,
  description: "Projet fictif.",
  status: "ACTIF",
  repo: "acme/agent-veille",
  siteUrl: null,
  journal: "to_write",
  publicProjects: [],
  openCards: 0,
  ...overrides,
})

const ALERTES = project("Alertes")
const TENDANCES = project("Tendances", { openCards: 3 })
const VEILLE = project("Veille")

const delivered = (done: number, current: string): RepoProgress => ({
  kind: "read",
  phases: [{ phase: "MVP", done, total: 2 }],
  current: { primary: current, secondary: `${done} sur 2 sub-projects livrés` },
})

function pendingReads(...projects: readonly ListedDevProject[]) {
  const deferred = new Map(
    projects.map(({ id }) => [id, Promise.withResolvers<RepoProgress>()] as const),
  )
  const reads = new Map([...deferred].map(([id, { promise }]) => [id, promise] as const))
  const answer = async (id: DevProjectId, progress: RepoProgress) => {
    await act(async () => {
      deferred.get(id)?.resolve(progress)
      await deferred.get(id)?.promise
    })
  }
  return { reads, answer }
}

function renderTable(
  projects: readonly ListedDevProject[],
  reads: ReadonlyMap<DevProjectId, Promise<RepoProgress>>,
) {
  const table = (progressReads: typeof reads) => (
    <TooltipProvider>
      <DevProjectsTable projects={projects} progressReads={progressReads} />
    </TooltipProvider>
  )
  const { rerender } = render(table(reads))
  return {
    refresh: (next: typeof reads) => {
      rerender(table(next))
    },
  }
}

const rowOf = ({ name }: ListedDevProject) =>
  screen.getByRole("row", { name: `Voir le détail : ${name}` })

const rowNames = () =>
  screen
    .getAllByRole("row", { name: /^Voir le détail/ })
    .map((row) => row.getAttribute("aria-label")?.replace("Voir le détail : ", ""))

const skeletonsIn = (row: HTMLElement) => row.querySelectorAll('[data-slot="skeleton"]').length

const ringsIn = (row: HTMLElement) =>
  within(row)
    .queryAllByRole("img", { name: /livrée/ })
    .map((ring) => ring.getAttribute("aria-label"))

describe("DevProjectsTable", () => {
  it("shows the projects at once and fills a line when its repository answers", async () => {
    const { reads, answer } = pendingReads(ALERTES, TENDANCES)
    renderTable([ALERTES, TENDANCES], reads)

    const before = [skeletonsIn(rowOf(ALERTES)), skeletonsIn(rowOf(TENDANCES))]
    expect(before).toEqual([2, 2])
    expect(within(rowOf(TENDANCES)).getByRole("cell", { name: "3" })).toBeInTheDocument()

    await answer(TENDANCES.id, delivered(1, "Envoi"))

    expect(ringsIn(rowOf(TENDANCES))).toEqual(["MVP : 1 sur 2 livrées"])
    expect(rowOf(TENDANCES)).toHaveTextContent("Envoi1 sur 2 sub-projects livrés")
    expect(skeletonsIn(rowOf(TENDANCES))).toBe(0)
    expect(skeletonsIn(rowOf(ALERTES))).toBe(2)
  })

  it("keeps the search and the sort chosen while a repository is still being read", async () => {
    const user = userEvent.setup()
    const { reads, answer } = pendingReads(ALERTES, TENDANCES, VEILLE)
    renderTable([ALERTES, TENDANCES, VEILLE], reads)
    await user.type(screen.getByRole("searchbox"), "e")
    await user.click(screen.getByRole("button", { name: "Projet" }))
    await user.click(screen.getByRole("button", { name: "Projet" }))

    await answer(ALERTES.id, delivered(2, "Collecte"))

    expect(rowOf(ALERTES)).toHaveTextContent("Collecte")
    expect(screen.getByRole("searchbox")).toHaveValue("e")
    expect(rowNames()).toEqual(["Veille", "Tendances", "Alertes"])
  })

  it("ranks a line not read yet as a line without value when sorted by features", async () => {
    const user = userEvent.setup()
    const { reads, answer } = pendingReads(ALERTES, TENDANCES, VEILLE)
    renderTable([ALERTES, TENDANCES, VEILLE], reads)
    await answer(TENDANCES.id, delivered(1, "Envoi"))
    await user.click(screen.getByRole("button", { name: "Features" }))
    await user.click(screen.getByRole("button", { name: "Features" }))
    expect(rowNames()).toEqual(["Tendances", "Alertes", "Veille"])

    await answer(VEILLE.id, delivered(2, "Collecte"))

    expect(rowNames()).toEqual(["Veille", "Tendances", "Alertes"])
  })

  it("says the features are unavailable on the failed line alone", async () => {
    const { reads, answer } = pendingReads(ALERTES, TENDANCES)
    renderTable([ALERTES, TENDANCES], reads)

    await answer(ALERTES.id, { kind: "unavailable" })

    expect(rowOf(ALERTES)).toHaveTextContent("Indisponible")
    expect(skeletonsIn(rowOf(ALERTES))).toBe(0)
    expect(rowOf(TENDANCES)).not.toHaveTextContent("Indisponible")
    expect(skeletonsIn(rowOf(TENDANCES))).toBe(2)
  })

  it("says the features are unavailable when a read breaks off", async () => {
    const reads = new Map([[ALERTES.id, Promise.reject(new Error("connection lost"))]])

    renderTable([ALERTES], reads)

    expect(await screen.findByText("Indisponible")).toBeInTheDocument()
    expect(skeletonsIn(rowOf(ALERTES))).toBe(0)
  })

  it("keeps the previous answer until a refreshed read answers", async () => {
    const first = pendingReads(ALERTES)
    const table = renderTable([ALERTES], first.reads)
    await first.answer(ALERTES.id, delivered(1, "Envoi"))
    const second = pendingReads(ALERTES)

    table.refresh(second.reads)

    expect(rowOf(ALERTES)).toHaveTextContent("Envoi")
    expect(skeletonsIn(rowOf(ALERTES))).toBe(0)
    await second.answer(ALERTES.id, delivered(2, "Collecte"))
    expect(rowOf(ALERTES)).toHaveTextContent("Collecte")
  })

  it("ignores the answer of a read that a refresh has replaced", async () => {
    const first = pendingReads(ALERTES)
    const table = renderTable([ALERTES], first.reads)
    const second = pendingReads(ALERTES)
    table.refresh(second.reads)
    await second.answer(ALERTES.id, delivered(2, "Collecte"))

    await first.answer(ALERTES.id, delivered(1, "Envoi"))

    expect(rowOf(ALERTES)).toHaveTextContent("Collecte")
    expect(rowOf(ALERTES)).not.toHaveTextContent("Envoi")
  })

  it("leaves the cells of a project without repository empty from the start", () => {
    const bare = project("Nu", { repo: null })

    renderTable([bare], new Map())

    expect(skeletonsIn(rowOf(bare))).toBe(0)
    expect(rowOf(bare)).not.toHaveTextContent("Indisponible")
    // Features, En cours, Projets publics, Journal et Cartes.
    expect(within(rowOf(bare)).getAllByText("—")).toHaveLength(5)
  })
})
