import { describe, expect, it } from "vitest"

import { purchaseCreateSchema, VAT_REQUIRED_MESSAGE, VAT_TOO_HIGH_MESSAGE } from "./purchase"

const validInput = {
  label: "Écran 27 pouces",
  supplier: "Acme Store",
  invoiceNumber: "AS-1",
  category: "MATERIEL",
  vatKind: "FACTUREE",
  htCents: "1000",
  vatCents: "200",
  professionalShare: "100",
  issuedOn: "2027-01-12",
  paidOn: "",
  notes: "",
  expenseId: "",
}

const issues = (result: {
  error?: { issues: readonly { path: PropertyKey[]; message: string }[] }
}) => result.error?.issues.map(({ path, message }) => ({ path, message })) ?? []

describe("purchaseCreateSchema", () => {
  it("converts an amount typed with a comma to cents", () => {
    const result = purchaseCreateSchema.parse({ ...validInput, htCents: "1000,50" })

    expect(result.htCents).toBe(100050)
  })

  it.each(["0", "101", "12,5"])("refuses the professional share %s", (professionalShare) => {
    const result = purchaseCreateSchema.safeParse({ ...validInput, professionalShare })

    expect(issues(result).map(({ path }) => path)).toEqual([["professionalShare"]])
  })

  it.each([
    ["a missing category", "category", "", "Choisissez une catégorie"],
    ["a missing VAT kind", "vatKind", "", "Choisissez le type de TVA"],
    ["a charged VAT without its amount", "vatCents", "", VAT_REQUIRED_MESSAGE],
    ["a VAT of 240,00 for 1 000,00 excluding tax", "vatCents", "240,00", VAT_TOO_HIGH_MESSAGE],
  ])("reports %s on its field in French", (_case, field, value, message) => {
    const result = purchaseCreateSchema.safeParse({ ...validInput, [field]: value })

    expect(issues(result)).toEqual([{ path: [field], message }])
  })

  it.each(["200,00", "200,03"])("accepts a VAT of %s for 1 000,00 excluding tax", (vatCents) => {
    const result = purchaseCreateSchema.safeParse({ ...validInput, vatCents })

    expect(result.success).toBe(true)
  })
})
