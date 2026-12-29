import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { month } from "@/testing/comptabilite"
import { forecastInvoice, forecastPhase, scenarioLine, TODAY, year2027 } from "@/testing/finances"

import { forecastIndicators } from "./forecast"
import {
  isMixedMonth,
  isNetUnknown,
  projectionNote,
  scenarioRhythm,
  yearLabel,
} from "./forecast-views"

const paidInMarch = (id: string, rate?: null) =>
  forecastInvoice({ id, paidOn: isoDayToDate("2027-03-05"), ...(rate === null && { rate }) })

describe("yearLabel", () => {
  it.each([
    { year: 2027, label: "2027, année en cours" },
    { year: 2026, label: "2026" },
  ])("labels $year as « $label »", ({ year, label }) => {
    const text = yearLabel(year, TODAY)

    expect(text).toBe(label)
  })
})

describe("isNetUnknown", () => {
  it.each([
    {
      money: "none of the paid invoices has a rate",
      invoices: [paidInMarch("a", null)],
      unknown: true,
    },
    {
      money: "one paid invoice has a rate",
      invoices: [paidInMarch("a", null), paidInMarch("b")],
      unknown: false,
    },
    { money: "nothing came in", invoices: [], unknown: false },
  ])("reads the month and the year the same when $money", ({ invoices, unknown }) => {
    const months = year2027({ invoices })

    const read = [...months.slice(2, 3), forecastIndicators(months, null)].map(isNetUnknown)

    expect(read).toEqual([unknown, unknown])
  })
})

describe("isMixedMonth", () => {
  it.each([
    {
      content: "one mission invoiced and another projected",
      invoices: [forecastInvoice({ id: "april", mission: "other", month: month("2027-04") })],
      mixed: true,
    },
    { content: "only projected work", invoices: [], mixed: false },
    {
      content: "only invoiced work",
      invoices: [forecastInvoice({ id: "april", month: month("2027-04") })],
      mixed: false,
    },
  ])("tells whether a month holds $content", ({ invoices, mixed }) => {
    const april = year2027({ invoices }).slice(3, 4)

    const result = april.map(isMixedMonth)

    expect(result).toEqual([mixed])
  })
})

describe("projectionNote", () => {
  it.each([
    { startDate: "2027-10-01", note: "À partir d'octobre" },
    { startDate: "2027-05-01", note: "À partir de mai" },
  ])("opens on « $note » from the first projected month", ({ startDate, note }) => {
    const phase = forecastPhase({
      startDate: isoDayToDate(startDate),
      endDate: isoDayToDate("2027-12-31"),
    })

    const text = projectionNote(year2027({ invoices: [], phases: [phase] }))

    expect(text).toBe(`${note}, les mois sont projetés depuis les phases de mission.`)
  })

  it("says nothing on a year without any projected month", () => {
    const text = projectionNote(year2027({ phases: [] }))

    expect(text).toBeNull()
  })
})

describe("scenarioRhythm", () => {
  it.each([
    { daysPerWeek: 0.5, days: "0,5 jour" },
    { daysPerWeek: 1, days: "1 jour" },
    { daysPerWeek: 2.5, days: "2,5 jours" },
  ])("writes $daysPerWeek days a week as « $days »", ({ daysPerWeek, days }) => {
    const text = scenarioRhythm(scenarioLine({ daysPerWeek }))

    expect(text.replace(/\s/g, " ")).toBe(`${days} par semaine à 600 €, 25 jours de congés`)
  })
})
