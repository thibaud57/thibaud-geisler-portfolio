import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { PageRecordProvider } from "@/components/features/admin/detail/page-record"
import { TooltipProvider } from "@/components/ui/tooltip"
import { repoFeaturesOf, trackedFeaturesOf } from "@/lib/dev/features"
import { devProjectIdSchema } from "@/lib/ids"
import { featureOut } from "@/testing/agent-os-fixtures"
import { devProjectOption } from "@/testing/dev-cards"

import { SplittableFeaturesCard } from "./SplittableFeaturesCard"

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/dev/projets/d1",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock("@/server/actions/dev-spec-sessions", () => ({ launchSpecSessionAction: vi.fn() }))
vi.mock("@/components/features/admin/agents/ActiveRunsProvider", () => ({
  useActiveRuns: () => ({ refresh: vi.fn() }),
}))

const project = {
  id: devProjectIdSchema.parse("d1"),
  name: "Agent de veille",
  repo: "acme/agent-veille",
}

const features = trackedFeaturesOf(repoFeaturesOf([featureOut("Tendances", "tendances")], []), [])

function renderCard({ splittable = true }: { splittable?: boolean } = {}) {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      Response.json({
        ok: true,
        features: [{ title: "Tendances", section: "mvp", hasCards: false }],
      }),
    ),
  )
  const user = userEvent.setup()
  render(
    <PageRecordProvider>
      <TooltipProvider>
        <SplittableFeaturesCard
          project={project}
          features={features}
          splittable={splittable}
          projectOptions={[devProjectOption({ value: project.id, label: project.name })]}
        />
      </TooltipProvider>
    </PageRecordProvider>,
  )
  return user
}

describe("SplittableFeaturesCard", () => {
  it("opens the split of the project on the feature to frame", async () => {
    const user = renderCard()

    await user.click(screen.getByRole("button", { name: "Découper une feature" }))

    const form = await screen.findByRole("dialog", { name: "Nouvelle session" })
    expect(form).toHaveTextContent("Découper une feature")
    expect(await screen.findByRole("combobox", { name: "Feature" })).toHaveTextContent("Tendances")
    expect(screen.getByRole("combobox", { name: "Projet" })).toHaveTextContent("Agent de veille")
  })

  it("offers no split on a project that is not split any more", () => {
    renderCard({ splittable: false })

    expect(screen.queryByRole("button", { name: "Découper une feature" })).not.toBeInTheDocument()
  })
})
