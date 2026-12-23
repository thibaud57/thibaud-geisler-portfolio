import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { TooltipProvider } from "@/components/ui/tooltip"

import { DriftAmount } from "./DriftAmount"

const DRIFT_MESSAGE = "Déclaré : 23 700 €. Factures actuelles : 11 700 €."

describe("DriftAmount", () => {
  it("shows the declared and current amounts on drift", async () => {
    const user = userEvent.setup()
    render(
      <TooltipProvider>
        <DriftAmount drift={{ declared: "23 700 €", current: "11 700 €" }}>23 700 €</DriftAmount>
      </TooltipProvider>,
    )

    await user.tab()

    expect(screen.getByRole("img", { name: DRIFT_MESSAGE })).toHaveFocus()
    expect(await screen.findByRole("tooltip")).toHaveTextContent(DRIFT_MESSAGE)
    expect(screen.getByText("23 700 €")).toBeInTheDocument()
  })

  it("renders the amount alone without drift", () => {
    const { container } = render(<DriftAmount drift={null}>23 700 €</DriftAmount>)

    expect(container).toHaveTextContent("23 700 €")
    expect(screen.queryByRole("img")).not.toBeInTheDocument()
  })
})
