import { render, screen } from "@testing-library/react"
import { Clock } from "lucide-react"
import { describe, expect, it } from "vitest"

import { FactCard } from "./FactCard"

describe("FactCard", () => {
  it("renders the glyph before the label", () => {
    render(
      <FactCard label="En attente" icon={Clock}>
        12
      </FactCard>,
    )

    const glyph = screen.getByText("En attente").firstElementChild
    expect(glyph).toHaveAttribute("aria-hidden", "true")
    expect(glyph?.firstElementChild?.tagName).toBe("svg")
  })

  it("renders the label alone without icon", () => {
    render(<FactCard label="En attente">12</FactCard>)

    expect(screen.getByText("En attente").children).toHaveLength(0)
  })
})
