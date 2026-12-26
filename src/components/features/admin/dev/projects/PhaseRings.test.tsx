import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { TooltipProvider } from "@/components/ui/tooltip"

import { PhaseRings } from "./PhaseRings"

const renderRings = (...phases: Parameters<typeof PhaseRings>[0]["phases"]) =>
  render(
    <TooltipProvider>
      <PhaseRings phases={phases} />
    </TooltipProvider>,
  )

describe("PhaseRings", () => {
  it("draws one ring per phase of the brainstorm", () => {
    renderRings({ phase: "MVP", done: 2, total: 3 }, { phase: "SANS_FEATURE", done: 1, total: 1 })

    const rings = screen.getAllByRole("img")

    expect(rings.map((ring) => ring.getAttribute("aria-label"))).toEqual(["MVP : 2 sur 3 livrées"])
  })

  it("shows the absent value without any phase of the brainstorm", () => {
    renderRings({ phase: "SANS_FEATURE", done: 1, total: 1 })

    expect(screen.queryByRole("img")).not.toBeInTheDocument()
    expect(screen.getByText("—")).toBeInTheDocument()
  })
})
