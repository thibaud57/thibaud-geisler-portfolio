import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { month } from "@/testing/comptabilite"
import { adminBankAccount, adminPlacement, statement } from "@/testing/finances"

import type { SetAside, Threshold } from "./treasury"
import {
  setAsideLines,
  thresholdViews,
  treasuryGroupMeta,
  treasuryRows,
  treasuryTotals,
} from "./treasury-views"

const PRO = adminBankAccount({
  id: "pro",
  name: "Compte pro",
  kind: "PRO",
  balanceCents: 2_140_000,
})
const CURRENT = adminBankAccount()
const JOINT = adminBankAccount({ id: "joint", name: "Compte commun", balanceCents: 40_000 })
const PROVISION = adminBankAccount({
  id: "tax",
  name: "Livret impôts",
  kind: "PROVISION",
  balanceCents: 500_000,
})

const savings = (id: string, name: string, overrides = {}) =>
  adminPlacement({
    id,
    name,
    category: "EPARGNE",
    targetShare: null,
    statements: [statement("2027-03-01", 1_600_000), statement("2026-12-31", 1_500_000)],
    ...overrides,
  })

const BOOKLET = savings("booklet", "Livret de sécurité")

describe("treasuryRows", () => {
  it("lists accounts then savings placements", () => {
    const paused = savings("reserve", "Épargne de réserve", { status: "EN_PAUSE" })

    const rows = treasuryRows([PROVISION, CURRENT, PRO, JOINT], [BOOKLET, paused])

    expect(rows.map(({ id }) => id)).toEqual([
      "pro",
      "joint",
      "current",
      "tax",
      "reserve",
      "booklet",
    ])
    expect(rows.at(-1)).toEqual({
      kind: "EPARGNE",
      id: "booklet",
      name: "Livret de sécurité",
      company: BOOKLET.company,
      balanceCents: 1_600_000,
      balanceOn: isoDayToDate("2027-03-01"),
    })
  })

  it("leaves out closed or statement-less savings", () => {
    const placements = [
      adminPlacement(),
      savings("closed", "Livret fermé", { status: "CLOTURE" }),
      savings("empty", "Livret neuf", { statements: [] }),
    ]

    const rows = treasuryRows([], placements)

    expect(rows).toEqual([])
  })
})

describe("treasuryTotals", () => {
  it("totals pro and provision apart, the savings counted in the balance", () => {
    const rows = treasuryRows([PRO, CURRENT, PROVISION], [BOOKLET])

    const totals = treasuryTotals(rows)

    expect(totals).toEqual({
      balanceCents: 4_800_000,
      proCents: 2_140_000,
      provisionCents: 500_000,
    })
  })
})

describe("treasuryGroupMeta", () => {
  it("totals the accounts", () => {
    const rows = treasuryRows([PRO, CURRENT], [])

    const meta = treasuryGroupMeta(rows)

    expect(meta).toBe("27\u202f000,00\u00a0€")
  })

  it("says the savings are tracked in the investments", () => {
    const rows = treasuryRows([], [BOOKLET])

    const meta = treasuryGroupMeta(rows)

    expect(meta).toBe("16\u202f000,00\u00a0€ · suivie dans Investissement")
  })
})

const setAsideOf = (overrides: Partial<SetAside> = {}): SetAside => ({
  taxCents: 36_000,
  taxBaseCents: 1_800_000,
  taxRateBp: 200,
  urssafCents: 200_000,
  urssafMonths: [month("2027-02")],
  urssafCurrentMonth: false,
  vatCents: 360_000,
  vatPeriodCount: 2,
  totalCents: 596_000,
  gaps: [],
  ...overrides,
})

const lineOf = (label: string, overrides: Partial<SetAside> = {}) =>
  setAsideLines(setAsideOf(overrides), 2027).find((line) => line.label === label)

describe("setAsideLines", () => {
  it("writes the three lines of the starting situation", () => {
    const set = setAsideOf()

    const lines = setAsideLines(set, 2027)

    expect(lines).toEqual([
      {
        label: "Impôt sur le revenu",
        basis: "2\u00a0% des 18\u202f000\u00a0€ encaissés en 2027",
        cents: 36_000,
        gap: null,
      },
      { label: "URSSAF", basis: "Mois non prélevé : février", cents: 200_000, gap: null },
      { label: "TVA à reverser", basis: "2 périodes", cents: 360_000, gap: null },
    ])
  })

  it.each<[string, Partial<SetAside>, string]>([
    ["several rates", { taxRateBp: null }, "sur 18\u202f000\u00a0€ encaissés en 2027"],
    ["nothing paid", { taxBaseCents: 0, taxRateBp: null }, "Aucun encaissement en 2027"],
  ])("words the tax basis with %s", (_, overrides, basis) => {
    const line = lineOf("Impôt sur le revenu", overrides)

    expect(line?.basis).toBe(basis)
  })

  it("claims no missing payment when every paid invoice lacks a rate", () => {
    const line = lineOf("Impôt sur le revenu", {
      taxBaseCents: 0,
      taxRateBp: null,
      gaps: ["tax_rate"],
    })

    expect(line?.basis).toBeNull()
  })

  it.each<[readonly string[], boolean, string]>([
    [["2027-01", "2027-02"], false, "Mois non prélevés : janvier et février"],
    [["2027-01", "2027-02", "2027-03"], false, "Mois non prélevés : janvier, février et mars"],
    [["2027-02"], true, "Février et le mois en cours"],
    [["2027-01", "2027-02"], true, "Janvier, février et le mois en cours"],
    [[], true, "Le mois en cours"],
    [[], false, "Aucune cotisation à isoler"],
    [["2026-12"], false, "Mois non prélevé : décembre 2026"],
    [["2026-12", "2027-01"], false, "Mois non prélevés : décembre 2026 et janvier"],
  ])("names the URSSAF months %j (current month: %s)", (months, urssafCurrentMonth, basis) => {
    const line = lineOf("URSSAF", { urssafMonths: months.map(month), urssafCurrentMonth })

    expect(line?.basis).toBe(basis)
  })

  it.each([
    [0, "Aucune TVA à reverser"],
    [1, "1 période"],
  ])("counts %i VAT periods", (vatPeriodCount, basis) => {
    const line = lineOf("TVA à reverser", { vatPeriodCount })

    expect(line?.basis).toBe(basis)
  })

  it("claims no VAT to pay nothing when the return frequency is missing", () => {
    const line = lineOf("TVA à reverser", {
      vatCents: 0,
      vatPeriodCount: 0,
      gaps: ["vat_regime"],
    })

    expect(line?.basis).toBeNull()
  })

  it("says on each line what is missing", () => {
    const set = setAsideOf({ gaps: ["tax_rate", "urssaf_rate", "vat_regime"] })

    const lines = setAsideLines(set, 2027)

    expect(lines.map(({ gap }) => gap)).toEqual([
      "Montant partiel : taux de provision manquant pour au moins une facture encaissée.",
      "Montant partiel : taux de cotisations manquant pour au moins un mois.",
      "Montant partiel : périodicité des CA3 manquante. Renseignez-la avec le régime de TVA, sur la fiche de votre entreprise.",
    ])
  })
})

const AHEAD = isoDayToDate("2027-05-15")

const HELD: readonly Threshold[] = [
  { key: "runway", ok: true, months: 21 },
  { key: "provision", ok: true, heldCents: 600_000, dueCents: 596_000, missingCents: 0 },
  { key: "late_invoice", ok: true, lateDays: 0 },
  { key: "signed_mission", ok: true, signedUntil: isoDayToDate("2027-06-30"), ahead: AHEAD },
]

const CROSSED: readonly Threshold[] = [
  { key: "runway", ok: false, months: 4 },
  { key: "provision", ok: false, heldCents: 500_000, dueCents: 596_000, missingCents: 96_000 },
  { key: "late_invoice", ok: false, lateDays: 45 },
  { key: "signed_mission", ok: false, signedUntil: null, ahead: AHEAD },
]

describe("thresholdViews", () => {
  it("measures each held threshold", () => {
    const views = thresholdViews(HELD)

    expect(views).toMatchObject([
      {
        key: "runway",
        label: "6 mois d'avance au moins",
        measure: "21,0 mois de minimum vital",
        ok: true,
      },
      {
        key: "provision",
        label: "Impôt, cotisations et TVA mis de côté",
        measure: "6\u202f000\u00a0€ sur 5\u202f960\u00a0€ à isoler",
        ok: true,
      },
      {
        key: "late_invoice",
        label: "Aucun retard de plus de 30 jours",
        measure: "Aucun retard",
        ok: true,
      },
      {
        key: "signed_mission",
        label: "Une mission signée à deux mois",
        measure: "Phase signée jusqu'en juin 2027",
        ok: true,
      },
    ])
  })

  it("measures a late invoice and a missing signature", () => {
    const views = thresholdViews(CROSSED)

    expect(views.slice(2).map(({ measure }) => measure)).toEqual([
      "Retard de 45 jours",
      "Aucune phase signée au 15 mai 2027",
    ])
  })

  it("writes the first day of a month as an ordinal", () => {
    const ahead = isoDayToDate("2027-05-01")

    const views = thresholdViews([{ key: "signed_mission", ok: false, signedUntil: null, ahead }])

    expect(views[0]?.measure).toBe("Aucune phase signée au 1er mai 2027")
  })

  it("says there is nothing to measure without a vital minimum", () => {
    const views = thresholdViews([{ key: "runway", ok: true, months: null }])

    expect(views[0]?.measure).toBe("Sans minimum vital, rien à mesurer")
  })

  it("words the alert of each crossed threshold", () => {
    const views = thresholdViews(CROSSED)

    expect(views).toMatchObject([
      {
        key: "runway",
        ok: false,
        title: "Moins de 6 mois d'avance",
        action: "Réduisez les versements et relancez la prospection.",
      },
      {
        key: "provision",
        ok: false,
        title: "960\u00a0€ à mettre de côté",
        action:
          "Virez cette somme sur un compte de provision : 5\u202f000\u00a0€ sont mis de côté, pour 5\u202f960\u00a0€ d'impôt, de cotisations et de TVA.",
      },
      {
        key: "late_invoice",
        ok: false,
        title: "Une facture a plus de 30 jours de retard",
        action: "Relancez le client.",
      },
      {
        key: "signed_mission",
        ok: false,
        title: "Aucune mission signée à deux mois",
        action: "Relancez la prospection.",
      },
    ])
  })

  it("keeps the cents wherever a provision is short of them", () => {
    const short = { heldCents: 596_000, dueCents: 596_037, missingCents: 37 }

    const views = thresholdViews([{ key: "provision", ok: false, ...short }])

    expect(views[0]).toMatchObject({
      title: "0,37\u00a0€ à mettre de côté",
      measure: "5\u202f960\u00a0€ sur 5\u202f960,37\u00a0€ à isoler",
      action:
        "Virez cette somme sur un compte de provision : 5\u202f960\u00a0€ sont mis de côté, pour 5\u202f960,37\u00a0€ d'impôt, de cotisations et de TVA.",
    })
  })

  it("writes an overdrawn provision with a typographic minus", () => {
    const overdrawn = { heldCents: -10_000, dueCents: 596_000, missingCents: 606_000 }

    const views = thresholdViews([{ key: "provision", ok: false, ...overdrawn }])

    expect(views[0]?.measure).toBe("\u2212100\u00a0€ sur 5\u202f960\u00a0€ à isoler")
  })
})
