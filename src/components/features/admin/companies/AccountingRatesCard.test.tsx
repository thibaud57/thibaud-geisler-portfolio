import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/server/actions/accounting-rates", () => ({
  createAccountingRateAction: vi.fn(),
  updateAccountingRateAction: vi.fn(),
  deleteAccountingRateAction: vi.fn(),
}))

import { TooltipProvider } from "@/components/ui/tooltip"
import { accountingRateIdSchema } from "@/lib/ids"
import type { AdminAccountingRate } from "@/server/queries/comptabilite"

import { AccountingRatesCard } from "./AccountingRatesCard"

const rates: readonly AdminAccountingRate[] = [
  {
    id: accountingRateIdSchema.parse("rate-1"),
    version: "2027-01-01T00:00:00.000Z",
    validFrom: new Date("2027-01-01"),
    contributionRateBp: 1290,
    withAcre: true,
    taxProvisionRateBp: 1000,
  },
  {
    id: accountingRateIdSchema.parse("rate-2"),
    version: "2028-01-01T00:00:00.000Z",
    validFrom: new Date("2028-01-01"),
    contributionRateBp: 2580,
    withAcre: false,
    taxProvisionRateBp: 1000,
  },
]

describe("AccountingRatesCard", () => {
  it("lists rates and marks the reduced ones", () => {
    render(<AccountingRatesCard rates={rates} />, { wrapper: TooltipProvider })

    const [, latest, oldest] = screen.getAllByRole("row")

    expect(latest).toHaveTextContent("01/01/2028")
    expect(latest).toHaveTextContent("25,8 %")
    expect(latest).toHaveTextContent("10 %")
    expect(latest).not.toHaveTextContent("Réduit par l'ACRE")
    expect(oldest).toHaveTextContent("01/01/2027")
    expect(oldest).toHaveTextContent("12,9 %Réduit par l'ACRE")
  })

  it("explains that nothing is computed without a rate", () => {
    render(<AccountingRatesCard rates={[]} />)

    expect(screen.getByText("Aucun taux")).toBeInTheDocument()
  })
})
