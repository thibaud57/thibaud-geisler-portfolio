import { render, screen, waitFor } from "@testing-library/react"
import userEvent, { type UserEvent } from "@testing-library/user-event"
import { toast } from "sonner"
import { describe, expect, it, vi } from "vitest"

import { devAuditIdSchema, devProjectIdSchema } from "@/lib/ids"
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
  {
    value: devProjectIdSchema.parse("d1"),
    label: "Agent de veille",
    secondary: "acme/agent-veille",
    hasRepo: true,
    hasSite: true,
  },
  {
    value: devProjectIdSchema.parse("d2"),
    label: "Tri des factures",
    secondary: "acme/tri-factures",
    hasRepo: true,
    hasSite: false,
  },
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

async function chooseKind(user: UserEvent, name: string) {
  // Au clavier : jsdom n'a pas la capture de pointeur que le Select Radix appelle au clic.
  screen.getByRole("combobox", { name: "Audit" }).focus()
  await user.keyboard("{Enter}")
  await user.click(await screen.findByRole("option", { name }))
}

async function submit(user: UserEvent) {
  const calls = vi.mocked(launchAuditAction).mock.calls.length
  // Le bouton retrouve son libellé une fois l'envoi précédent soldé.
  await user.click(await screen.findByRole("button", { name: "Lancer" }))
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

  it("empties the project field for a site audit when the chosen project has no site", async () => {
    vi.mocked(launchAuditAction).mockResolvedValue(refused)
    const user = userEvent.setup()
    render(<LaunchAuditDialog projectOptions={projectOptions} />)
    await openDialog(user)
    await chooseProject(user, /Tri des factures/)

    await chooseKind(user, "Site")

    expect(screen.getByLabelText("Projet")).toHaveTextContent("Choisir un projet")
  })

  it("sends no project and no key once the field was emptied, back on a repository audit too", async () => {
    vi.mocked(launchAuditAction).mockResolvedValue(refused)
    const user = userEvent.setup()
    render(<LaunchAuditDialog projectOptions={projectOptions} />)
    await openDialog(user)
    await chooseProject(user, /Tri des factures/)
    await chooseKind(user, "Site")
    await chooseKind(user, "Dépôt")

    await submit(user)

    const [[, sent] = []] = vi.mocked(launchAuditAction).mock.calls
    expect([sent?.get("projectId"), sent?.get("idempotencyKey")]).toEqual(["", null])
  })

  it("keeps a project that has a site from one kind to the other, each under its own key", async () => {
    vi.mocked(launchAuditAction).mockResolvedValue(refused)
    const user = userEvent.setup()
    render(<LaunchAuditDialog projectOptions={projectOptions} />)
    await openDialog(user)
    await chooseProject(user, /Agent de veille/)

    await chooseKind(user, "Site")
    await submit(user)
    await chooseKind(user, "Dépôt")
    await submit(user)
    await chooseKind(user, "Site")
    await submit(user)

    const sent = vi
      .mocked(launchAuditAction)
      .mock.calls.map(([, data]) => [data.get("kind"), data.get("projectId")])
    expect(sent).toEqual([
      ["SITE", "d1"],
      ["DEPOT", "d1"],
      ["SITE", "d1"],
    ])
    const [site, depot, again] = sentKeys()
    expect(depot).not.toBe(site)
    expect(again).toBe(site)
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
