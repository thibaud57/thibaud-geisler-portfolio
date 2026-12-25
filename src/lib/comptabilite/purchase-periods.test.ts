import { describe, expect, it } from "vitest"

import { isoDayToDate as day } from "@/lib/date-time"
import { JANUARY_RETURN, vatPurchase } from "@/testing/comptabilite"

import {
  assignPurchases,
  assignVatPurchases,
  purchaseVatOf,
  type TrackedVatPeriod,
  type VatPurchase,
} from "./purchase-periods"

const LIABLE_SINCE = day("2027-01-01")

const JANUARY: TrackedVatPeriod = { ...JANUARY_RETURN, recordId: null, declaredOn: null }
const DECLARED_JANUARY: TrackedVatPeriod = {
  ...JANUARY,
  recordId: "r1",
  declaredOn: day("2027-02-20"),
}
const FEBRUARY: TrackedVatPeriod = {
  kind: "CA3_MENSUELLE",
  periodStart: day("2027-02-01"),
  periodEnd: day("2027-02-28"),
  recordId: null,
  declaredOn: null,
}
const FIRST_QUARTER: TrackedVatPeriod = {
  kind: "CA3_TRIMESTRIELLE",
  periodStart: day("2027-01-01"),
  periodEnd: day("2027-03-31"),
  recordId: "q1",
  declaredOn: null,
}
const APRIL: TrackedVatPeriod = {
  ...FEBRUARY,
  periodStart: day("2027-04-01"),
  periodEnd: day("2027-04-30"),
}
const SECOND_QUARTER: TrackedVatPeriod = {
  ...FIRST_QUARTER,
  periodStart: day("2027-04-01"),
  periodEnd: day("2027-06-30"),
  recordId: "q2",
}

const JANUARY_KEY = "vat:CA3_MENSUELLE:2027-01-01"
const FEBRUARY_KEY = "vat:CA3_MENSUELLE:2027-02-01"
const APRIL_KEY = "vat:CA3_MENSUELLE:2027-04-01"

const selfAssessed = (overrides: Parameters<typeof vatPurchase>[0] = {}) =>
  vatPurchase({
    id: "hosting",
    category: "LOGICIEL",
    vatKind: "AUTOLIQUIDEE",
    htCents: 10_800,
    vatCents: null,
    paidOn: null,
    ...overrides,
  })

const idsByPeriod = (assigned: ReadonlyMap<string, readonly VatPurchase[]>) =>
  Object.fromEntries([...assigned].map(([key, held]) => [key, held.map(({ id }) => id)]))

describe("assignPurchases", () => {
  it("assigns a purchase to the period of its VAT day", () => {
    const billed = vatPurchase({ paidOn: day("2027-01-15") })
    const reversed = selfAssessed({ issuedOn: day("2027-02-03") })

    const assigned = assignPurchases([billed, reversed], [JANUARY, FEBRUARY], LIABLE_SINCE)

    expect(idsByPeriod(assigned)).toEqual({
      [JANUARY_KEY]: ["screen"],
      [FEBRUARY_KEY]: ["hosting"],
    })
  })

  it("rolls a purchase entered after its declaration to the next open period", () => {
    const keyboard = vatPurchase({ id: "keyboard", vatCents: 3_000, paidOn: day("2027-01-20") })

    const assigned = assignPurchases([keyboard], [DECLARED_JANUARY, FEBRUARY], LIABLE_SINCE)

    expect(idsByPeriod(assigned)).toEqual({ [FEBRUARY_KEY]: ["keyboard"] })
    expect(purchaseVatOf(FEBRUARY, assigned.get(FEBRUARY_KEY) ?? [])).toMatchObject({
      recoverableCents: 3_000,
      lateCents: 3_000,
    })
  })

  it("leaves a purchase of the current month without a period", () => {
    const purchase = vatPurchase({ issuedOn: day("2027-03-02"), paidOn: day("2027-03-04") })

    const assigned = assignPurchases([purchase], [JANUARY, FEBRUARY], LIABLE_SINCE)

    expect(idsByPeriod(assigned)).toEqual({})
  })

  it.each<[string, Partial<Omit<VatPurchase, "id">>, Date | null]>([
    ["its payment moves to March", { paidOn: day("2027-03-04") }, LIABLE_SINCE],
    ["it loses its VAT", { vatKind: "SANS_TVA", vatCents: null }, LIABLE_SINCE],
    ["its category gets excluded", { category: "HOTEL" }, LIABLE_SINCE],
    ["the publisher returns to the exemption", {}, null],
  ])("keeps an attached purchase on its record when %s", (_case, change, vatLiableSince) => {
    const attached = vatPurchase({ vatDeclarationId: "r1", ...change })

    const assigned = assignPurchases([attached], [DECLARED_JANUARY, FEBRUARY], vatLiableSince)

    expect(idsByPeriod(assigned)).toEqual({ [JANUARY_KEY]: ["screen"] })
  })

  it("prefers the shortest open period that holds the day", () => {
    const purchase = vatPurchase({ paidOn: day("2027-01-10") })

    const assigned = assignPurchases([purchase], [FIRST_QUARTER, FEBRUARY, JANUARY], LIABLE_SINCE)

    expect(idsByPeriod(assigned)).toEqual({ [JANUARY_KEY]: ["screen"] })
  })

  it.each<[string, TrackedVatPeriod[], string]>([
    ["the earliest of the later periods", [APRIL, FEBRUARY], FEBRUARY_KEY],
    ["the shortest of two periods of the same start", [SECOND_QUARTER, APRIL], APRIL_KEY],
  ])("falls back to %s", (_case, periods, expected) => {
    const purchase = vatPurchase({ paidOn: day("2027-01-20") })

    const assigned = assignPurchases([purchase], periods, LIABLE_SINCE)

    expect(idsByPeriod(assigned)).toEqual({ [expected]: ["screen"] })
  })

  it("skips a period declared before an older open one", () => {
    const january = vatPurchase({ paidOn: day("2027-01-20") })
    const february = vatPurchase({ id: "keyboard", paidOn: day("2027-02-10") })
    const periods = [JANUARY, { ...FEBRUARY, recordId: "r2", declaredOn: day("2027-03-10") }]

    const assigned = assignPurchases([january, february], periods, LIABLE_SINCE)

    expect(idsByPeriod(assigned)).toEqual({ [JANUARY_KEY]: ["screen"] })
  })

  it("never assigns a purchase to a 3514 deposit", () => {
    const deposit: TrackedVatPeriod = { ...JANUARY, kind: "ACOMPTE_3514", recordId: "d1" }

    const assigned = assignPurchases([vatPurchase()], [deposit, FEBRUARY], LIABLE_SINCE)

    expect(idsByPeriod(assigned)).toEqual({ [FEBRUARY_KEY]: ["screen"] })
  })

  it.each<[string, Partial<Omit<VatPurchase, "id">>]>([
    ["without VAT", { vatKind: "SANS_TVA", vatCents: null }],
    ["without its file", { hasFile: false }],
    ["issued before the liability", { issuedOn: day("2026-12-30") }],
  ])("ignores a purchase that brings no VAT: %s", (_case, overrides) => {
    const purchase = vatPurchase(overrides)

    const assigned = assignPurchases([purchase], [JANUARY, FEBRUARY], LIABLE_SINCE)

    expect(idsByPeriod(assigned)).toEqual({})
  })
})

describe("purchaseVatOf", () => {
  it("sums the VAT of a period", () => {
    const purchases = [vatPurchase(), selfAssessed()]

    const vat = purchaseVatOf(JANUARY, purchases)

    expect(vat).toEqual({
      selfAssessedBaseCents: 10_800,
      selfAssessedCents: 2_160,
      recoverableCents: 22_160,
      equipmentCents: 20_000,
      lateCents: 0,
    })
  })

  it("counts a late equipment purchase as late only", () => {
    const late = vatPurchase({ vatCents: 16_500, paidOn: day("2027-01-20") })
    const onTime = vatPurchase({ id: "laptop", vatCents: 4_000, paidOn: day("2027-02-10") })

    const vat = purchaseVatOf(FEBRUARY, [late, onTime])

    expect(vat).toMatchObject({
      recoverableCents: 20_500,
      equipmentCents: 4_000,
      lateCents: 16_500,
    })
  })

  it("keeps an equipment purchase whose payment moved after the period as equipment", () => {
    const moved = vatPurchase({ vatDeclarationId: "r1", paidOn: day("2027-03-04") })

    const vat = purchaseVatOf(JANUARY, [moved])

    expect(vat).toMatchObject({ equipmentCents: 20_000, lateCents: 0 })
  })

  it.each<[string, Partial<Omit<VatPurchase, "id">>, number]>([
    ["an excluded category", { category: "TRANSPORT" }, 0],
    ["a mixed use", { professionalShare: 60 }, 1_296],
  ])(
    "owes the whole self-assessed VAT and deducts only the share of %s",
    (_case, overrides, recoverableCents) => {
      const assigned = assignPurchases([selfAssessed(overrides)], [JANUARY], LIABLE_SINCE)

      const vat = purchaseVatOf(JANUARY, assigned.get(JANUARY_KEY) ?? [])

      expect(vat).toMatchObject({ selfAssessedCents: 2_160, recoverableCents })
    },
  )
})

describe("assignVatPurchases", () => {
  it("does not take a derived period with a declared record for an open one", () => {
    const periods = [JANUARY_RETURN, FEBRUARY]
    const records = [{ ...JANUARY_RETURN, id: "r1", declaredOn: day("2027-02-20") }]
    const keyboard = vatPurchase({ id: "keyboard", paidOn: day("2027-01-20") })

    const assigned = assignVatPurchases([keyboard], periods, records, LIABLE_SINCE)

    expect(idsByPeriod(assigned)).toEqual({ [FEBRUARY_KEY]: ["keyboard"] })
  })
})
