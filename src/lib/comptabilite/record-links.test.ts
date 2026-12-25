import { describe, expect, it } from "vitest"

import { accountingRecordHref, isAccountingEntity } from "./record-links"

const invoiceId = "0192f2c0-0000-7000-8000-0000000000f1"
const purchaseId = "0192f2c0-0000-7000-8000-0000000000f3"

describe("accountingRecordHref", () => {
  it.each([
    ["invoice", invoiceId, `/admin/facturation?detail=${invoiceId}`],
    ["purchase", purchaseId, `/admin/achats?detail=${purchaseId}`],
    ["urssaf-declaration", "urssaf:2027-02", "/admin/declarations/urssaf?detail=urssaf:2027-02"],
    [
      "vat-declaration",
      "vat:CA3_MENSUELLE:2027-01-01",
      "/admin/declarations/tva?detail=vat:CA3_MENSUELLE:2027-01-01",
    ],
    ["accounting-rate", "0192f2c0-0000-7000-8000-0000000000f2", "/admin/facturation/taux"],
  ] as const)("opens a written %s", (entity, id, expected) => {
    const href = accountingRecordHref(entity, id)

    expect(href).toBe(expected)
  })

  it.each([
    ["invoice", `${invoiceId}&detail=autre`],
    ["invoice", "urssaf:2027-02"],
    ["purchase", "vat:CA3_MENSUELLE:2027-01-01"],
    ["urssaf-declaration", "vat:CA3_MENSUELLE:2027-01-01"],
    ["urssaf-declaration", "urssaf:2027-02&x=1"],
    ["vat-declaration", "urssaf:2027-02"],
    ["vat-declaration", "vat:CA3_MENSUELLE:2027-02-31"],
  ] as const)("gives no link to a %s identified by %j", (entity, id) => {
    const href = accountingRecordHref(entity, id)

    expect(href).toBeNull()
  })
})

describe("isAccountingEntity", () => {
  it.each(["invoice", "purchase", "accounting-rate", "urssaf-declaration", "vat-declaration"])(
    "accepts %s",
    (entity) => {
      const result = isAccountingEntity(entity)

      expect(result).toBe(true)
    },
  )

  it.each(["company", "mission", "", "Invoice"])("refuses %j", (entity) => {
    const result = isAccountingEntity(entity)

    expect(result).toBe(false)
  })
})
