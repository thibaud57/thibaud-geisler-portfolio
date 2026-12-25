import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { PageRecordProvider, usePageRecord } from "@/components/features/admin/detail/page-record"
import { TooltipProvider } from "@/components/ui/tooltip"
import {
  repoFeaturesOf,
  trackedFeaturesOf,
  type FeatureCard,
  type TrackedFeature,
} from "@/lib/dev/features"
import { devProjectIdSchema } from "@/lib/ids"
import { featureOut, repoSpecOut } from "@/testing/agent-os-fixtures"
import { featureCard } from "@/testing/dev-cards"

import { FeaturesCard } from "./FeaturesCard"

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/dev/projets/p1",
  useSearchParams: () => new URLSearchParams(),
}))

const REPO = "acme/agent-veille"
const project = { id: devProjectIdSchema.parse("p1"), name: "Agent de veille", repo: REPO }

const sending = featureCard({ status: "EN_COURS", subproject: "alertes/02-envoi" })

const featuresWith = (cards: readonly FeatureCard[] = [sending]) =>
  trackedFeaturesOf(
    repoFeaturesOf(
      [
        featureOut("Collecte", "collecte"),
        featureOut("Alertes", "alertes", { number: 2 }),
        featureOut("Tendances", "tendances", { section: "post_mvp", number: 3 }),
      ],
      [
        repoSpecOut("collecte/01-schema", { status: "implemented" }),
        repoSpecOut("alertes/01-schema", {
          status: "implemented",
          plan_path: "docs/superpowers/plans/alertes/01-schema.md",
        }),
        repoSpecOut("alertes/02-envoi"),
      ],
    ),
    cards,
  )

function PublishedRecord() {
  return <output>{usePageRecord().detail?.id ?? "aucune fiche"}</output>
}

function renderCard(
  features: readonly TrackedFeature[] | null = featuresWith(),
  { splittable = true }: { splittable?: boolean } = {},
) {
  const user = userEvent.setup()
  const onSplit = vi.fn()
  render(
    <PageRecordProvider>
      <TooltipProvider>
        <FeaturesCard project={project} features={features} onSplit={splittable ? onSplit : null} />
        <PublishedRecord />
      </TooltipProvider>
    </PageRecordProvider>,
  )
  const openDetail = async (title: string) => {
    await user.click(screen.getByRole("row", { name: `Voir le détail : ${title}` }))
    return screen.findByRole("dialog")
  }
  return { user, onSplit, openDetail }
}

const splitButton = () => screen.queryByRole("button", { name: "Découper" })
const cardButton = () => screen.queryByRole("button", { name: "Découper une feature" })

describe("FeaturesCard", () => {
  it("counts the whole phase when the search hides some of its features", async () => {
    const { user } = renderCard()

    await user.type(screen.getByRole("searchbox"), "alert")

    expect(screen.getByRole("table")).toHaveTextContent("MVP- 1 sur 2 livrées")
    expect(screen.getByRole("table")).not.toHaveTextContent("Collecte")
  })

  it("lists the sub-projects of a feature with their spec, card and plan", async () => {
    const { openDetail } = renderCard()

    const detail = await openDetail("Alertes")

    expect(detail).toHaveTextContent("Agent de veille · MVP, Feature 2")
    expect(detail).toHaveTextContent("1 sur 2")
    expect(detail).toHaveTextContent("C-22 · En cours")
    expect(screen.getByRole("link", { name: "02 · Spec envoi" })).toHaveAttribute(
      "href",
      `https://github.com/${REPO}/blob/develop/docs/superpowers/specs/alertes/02-envoi-design.md`,
    )
    expect(screen.getByRole("link", { name: "Ouvrir le plan 01" })).toHaveAttribute(
      "href",
      `https://github.com/${REPO}/blob/develop/docs/superpowers/plans/alertes/01-schema.md`,
    )
    expect(screen.queryByRole("link", { name: "Ouvrir le plan 02" })).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "alertes" })).toHaveAttribute(
      "href",
      `https://github.com/${REPO}/tree/develop/docs/superpowers/specs/alertes`,
    )
    expect(splitButton()).not.toBeInTheDocument()
  })

  it("keeps the open feature out of the address and away from the assistant", async () => {
    const { openDetail } = renderCard()

    await openDetail("Alertes")

    expect(window.location.search).toBe("")
    expect(screen.getByRole("status", { hidden: true })).toHaveTextContent("aucune fiche")
  })

  it("offers to split a feature to frame", async () => {
    const { user, onSplit, openDetail } = renderCard()
    const detail = await openDetail("Tendances")

    expect(detail).toHaveTextContent("Pas encore découpée : aucune spec dans le dépôt.")
    await user.click(screen.getByRole("button", { name: "Découper" }))

    await vi.waitFor(() => {
      expect(onSplit).toHaveBeenCalledWith("Tendances")
    })
  })

  it("offers no split on the second of two features with the same slug", async () => {
    const homonyms = repoFeaturesOf(
      [
        featureOut("Alertes", "alertes"),
        featureOut("Alertes par courriel", "alertes", { section: "post_mvp", number: 2 }),
      ],
      [repoSpecOut("alertes/01-schema")],
    )
    const { openDetail } = renderCard(trackedFeaturesOf(homonyms, []))

    await openDetail("Alertes par courriel")

    expect(splitButton()).not.toBeInTheDocument()
  })

  it("holds the split back while its pull request awaits its merge", async () => {
    const pending = featureCard({ subproject: "tendances/01-schema", specPullRequestState: "OPEN" })
    const { openDetail } = renderCard(featuresWith([pending]))

    const detail = await openDetail("Tendances")

    expect(detail).toHaveTextContent("Découpage en attente de merge.")
    expect(splitButton()).not.toBeInTheDocument()
  })

  it("aims the card button at the first feature to split", async () => {
    const { user, onSplit } = renderCard()

    await user.click(screen.getByRole("button", { name: "Découper une feature" }))

    expect(onSplit).toHaveBeenCalledWith("Tendances")
  })

  it("offers no split without a way to launch one", async () => {
    const { openDetail } = renderCard(featuresWith(), { splittable: false })
    expect(cardButton()).not.toBeInTheDocument()

    await openDetail("Tendances")

    expect(splitButton()).not.toBeInTheDocument()
  })

  it("says where to write the BRAINSTORM without any feature", () => {
    renderCard([])

    expect(screen.getByText("Aucune feature")).toBeInTheDocument()
    expect(screen.getByText("Rédigez la BRAINSTORM depuis Specs & docs.")).toBeInTheDocument()
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument()
  })

  it("says the features are unavailable, without a split whose target is unknown", () => {
    renderCard(null)

    expect(screen.getByText("Features indisponibles pour le moment.")).toBeInTheDocument()
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument()
    expect(cardButton()).not.toBeInTheDocument()
  })
})
