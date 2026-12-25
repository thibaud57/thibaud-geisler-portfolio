import { render, screen, waitFor } from "@testing-library/react"
import userEvent, { type UserEvent } from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { devCardIdSchema, devProjectIdSchema } from "@/lib/ids"
import type { DevProjectFeaturesResponse } from "@/lib/schemas/dev-spec-session"
import { launchSpecSessionAction } from "@/server/actions/dev-spec-sessions"
import type { SpecSessionFormState } from "@/server/actions/dev-spec-sessions.types"

import { NewSpecSessionDialog } from "./NewSpecSessionDialog"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/server/actions/dev-spec-sessions", () => ({ launchSpecSessionAction: vi.fn() }))
vi.mock("@/components/features/admin/agents/ActiveRunsProvider", () => ({
  useActiveRuns: () => ({ refresh: vi.fn() }),
}))

const WATCH_ID = devProjectIdSchema.parse("d1")
const MUSIC_ID = devProjectIdSchema.parse("d2")

const projectOptions = () => [
  { value: WATCH_ID, label: "Agent de veille", secondary: "acme/agent-veille" },
  { value: MUSIC_ID, label: "Veille musicale", secondary: "acme/veille-musicale" },
]

const listing = (...titles: string[]): DevProjectFeaturesResponse => ({
  ok: true,
  features: titles.map((title) => ({ title, section: "mvp", hasCards: false })),
})

const refused = (): SpecSessionFormState => ({
  ok: false,
  errors: { form: ["Une session travaille déjà sur ces documents"] },
  message: null,
})

const ADDRESS_PENDING = "Cliquez sur « Ajouter » ou videz le champ"

const addressPending = (): SpecSessionFormState => ({
  ok: false,
  errors: { urlDraft: [ADDRESS_PENDING] },
  message: null,
})

const answering = (body: DevProjectFeaturesResponse) => Promise.resolve(Response.json(body))

const sentField = (name: string) => vi.mocked(launchSpecSessionAction).mock.calls[0]?.[1].get(name)

async function openDialog(user: UserEvent) {
  await user.click(screen.getByRole("button", { name: "Nouvelle session" }))
}

async function submit(user: UserEvent) {
  await user.click(screen.getByRole("button", { name: "Lancer la session" }))
  await waitFor(() => {
    expect(launchSpecSessionAction).toHaveBeenCalled()
  })
}

const featureField = () => screen.getByRole("combobox", { name: "Feature" })

const cardPreset = () => ({
  kind: "quick_spec" as const,
  projectId: MUSIC_ID,
  title: "Alerte envoyée deux fois",
  notes: "La même alerte part à chaque relance.",
  cardId: devCardIdSchema.parse("c1"),
})

const SOURCE_URL = "https://docs.example.com/alertes"
const REMOVE_SOURCE = "Retirer docs.example.com/alertes"

// La spec rapide d'une carte, avec une adresse déjà jointe.
async function openWithSource(user: UserEvent) {
  vi.stubGlobal("fetch", () => answering(listing("Alertes")))
  render(<NewSpecSessionDialog projectOptions={projectOptions()} preset={cardPreset()} open />)
  await user.type(screen.getByLabelText("Ajouter une URL"), `${SOURCE_URL}{Enter}`)
}

beforeEach(() => {
  vi.mocked(launchSpecSessionAction).mockResolvedValue(refused())
})

describe("NewSpecSessionDialog", () => {
  it("sends the feature of the chosen project when the one left answers late", async () => {
    const late = Promise.withResolvers<Response>()
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) =>
        path.includes(MUSIC_ID) ? answering(listing("Catalogue")) : late.promise,
      ),
    )
    const user = userEvent.setup()
    render(<NewSpecSessionDialog projectOptions={projectOptions()} preset={null} />)
    await openDialog(user)
    await user.click(screen.getByRole("combobox", { name: "Projet" }))
    await user.click(await screen.findByRole("option", { name: /Veille musicale/ }))
    await waitFor(() => {
      expect(featureField()).toHaveTextContent("Catalogue")
    })

    late.resolve(Response.json(listing("Alertes")))
    await submit(user)

    expect([sentField("projectId"), sentField("feature")]).toEqual([MUSIC_ID, "Catalogue"])
  })

  it("leaves the feature to be chosen when a card opens its quick spec", async () => {
    vi.stubGlobal("fetch", () => answering(listing("Alertes")))
    const user = userEvent.setup()
    render(<NewSpecSessionDialog projectOptions={projectOptions()} preset={cardPreset()} open />)
    await waitFor(() => {
      expect(screen.getByRole("combobox", { name: "Projet" })).toHaveTextContent("Veille musicale")
    })

    await submit(user)

    expect(
      ["type", "projectId", "feature", "title", "instructions", "cardId"].map(sentField),
    ).toEqual([
      "SPEC_RAPIDE",
      MUSIC_ID,
      "",
      "Alerte envoyée deux fois",
      "La même alerte part à chaque relance.",
      "c1",
    ])
  })

  it("asks only for the name of a new feature when the repository has no BRAINSTORM", async () => {
    vi.stubGlobal("fetch", () => answering({ ok: false, reason: "no_brainstorm" }))
    const user = userEvent.setup()
    render(<NewSpecSessionDialog projectOptions={projectOptions()} preset={null} />)
    await openDialog(user)

    await user.type(await screen.findByLabelText("Nom de la feature"), "Alertes")
    await submit(user)

    expect([sentField("feature"), sentField("newFeature")]).toEqual(["Alertes", "true"])
  })

  it("sends no feature and keeps the input while the features cannot be read", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")))
    const user = userEvent.setup()
    render(<NewSpecSessionDialog projectOptions={projectOptions()} preset={null} />)
    await openDialog(user)
    await screen.findByText("Features indisponibles pour le moment.")
    await user.type(screen.getByLabelText("Consigne"), "Découper les alertes.")

    await submit(user)

    expect([sentField("feature"), sentField("newFeature")]).toEqual(["", "false"])
    expect(screen.getByLabelText("Consigne")).toHaveValue("Découper les alertes.")
  })

  it("reads unavailable features again when the same project is chosen", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => answering(listing("Alertes"))).mockRejectedValueOnce(new TypeError("offline")),
    )
    const user = userEvent.setup()
    render(<NewSpecSessionDialog projectOptions={projectOptions()} preset={null} />)
    await openDialog(user)
    await screen.findByText("Features indisponibles pour le moment.")
    await user.type(screen.getByLabelText("Consigne"), "Découper les alertes.")

    await user.click(screen.getByRole("combobox", { name: "Projet" }))
    await user.click(await screen.findByRole("option", { name: /Agent de veille/ }))

    await waitFor(() => {
      expect(featureField()).toHaveTextContent("Alertes")
    })
    expect(screen.getByLabelText("Consigne")).toHaveValue("Découper les alertes.")
  })

  it("removes a source without launching the session", async () => {
    const user = userEvent.setup()
    await openWithSource(user)

    await user.click(screen.getByRole("button", { name: REMOVE_SOURCE }))

    expect(screen.queryByRole("button", { name: REMOVE_SOURCE })).not.toBeInTheDocument()
    expect(launchSpecSessionAction).not.toHaveBeenCalled()
  })

  it.each([
    {
      way: "added",
      settle: (user: UserEvent) => user.click(screen.getByRole("button", { name: "Ajouter" })),
    },
    {
      way: "emptied",
      settle: (user: UserEvent) => user.clear(screen.getByLabelText("Ajouter une URL")),
    },
  ])("asks to settle a typed address until it is $way", async ({ settle }) => {
    vi.mocked(launchSpecSessionAction).mockResolvedValue(addressPending())
    vi.stubGlobal("fetch", () => answering(listing("Alertes")))
    const user = userEvent.setup()
    render(<NewSpecSessionDialog projectOptions={projectOptions()} preset={cardPreset()} open />)
    await user.type(screen.getByLabelText("Ajouter une URL"), SOURCE_URL)
    await submit(user)
    await screen.findByText(ADDRESS_PENDING)
    expect(sentField("urlDraft")).toBe(SOURCE_URL)
    expect(screen.getByLabelText("Ajouter une URL")).toHaveValue(SOURCE_URL)

    await settle(user)

    expect(screen.queryByText(ADDRESS_PENDING)).not.toBeInTheDocument()
    await user.type(screen.getByLabelText("Ajouter une URL"), "h")
    expect(screen.queryByText(ADDRESS_PENDING)).not.toBeInTheDocument()
  })

  it("brings the refusal of an address left unadded into view at each launch", async () => {
    vi.mocked(launchSpecSessionAction).mockImplementation(() => Promise.resolve(addressPending()))
    const reveal = vi.spyOn(Element.prototype, "scrollIntoView")
    const user = userEvent.setup()
    await openWithSource(user)
    await user.type(screen.getByLabelText("Ajouter une URL"), SOURCE_URL)
    await submit(user)
    await screen.findByText(ADDRESS_PENDING)
    reveal.mockClear()

    await user.click(screen.getByRole("button", { name: "Lancer la session" }))

    await waitFor(() => {
      expect(reveal).toHaveBeenCalledWith({ block: "nearest" })
    })
  })

  it("launches on Enter in the title with its source still attached", async () => {
    const user = userEvent.setup()
    await openWithSource(user)

    await user.type(screen.getByLabelText("Titre"), "{Enter}")

    await waitFor(() => {
      expect(launchSpecSessionAction).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(launchSpecSessionAction).mock.calls[0]?.[1].getAll("urls")).toEqual([
      SOURCE_URL,
    ])
    expect(screen.getByRole("button", { name: REMOVE_SOURCE })).toBeInTheDocument()
  })
})
