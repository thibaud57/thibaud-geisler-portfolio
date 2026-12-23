import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { TooltipProvider } from "@/components/ui/tooltip"
import { companyIdSchema } from "@/lib/ids"

import { ContributionsAmount } from "./ContributionsAmount"

const PUBLISHER_ID = companyIdSchema.parse("0193c0de-0000-7000-8000-000000000001")

describe("ContributionsAmount", () => {
  it("shows the applied rate in a focusable tooltip", async () => {
    const user = userEvent.setup()
    render(
      <TooltipProvider>
        <ContributionsAmount
          amount="1 509,00 €"
          rate={{ contributionRateBp: 1290, withAcre: true }}
          publisherCompanyId={PUBLISHER_ID}
        />
      </TooltipProvider>,
    )

    await user.tab()

    const trigger = screen.getByRole("img", { name: /^1 509,00 €, 12,9\s%, réduit par l'ACRE$/ })
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveTextContent("1 509,00 €")
    expect(await screen.findByRole("tooltip")).toHaveTextContent("réduit par l'ACRE")
  })

  it("links a missing rate to the publisher company", () => {
    render(<ContributionsAmount amount={null} rate={null} publisherCompanyId={PUBLISHER_ID} />)

    const link = screen.getByRole("link", { name: "Taux manquant" })

    expect(link).toHaveAttribute("href", `/admin/entreprises/${PUBLISHER_ID}`)
  })
})
