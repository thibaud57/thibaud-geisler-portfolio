import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import type { ForecastMonth } from "@/lib/finances/forecast"
import {
  invoiceOfRank,
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedActivityReport,
  seedClientMission,
  seedForecastAdjustment,
  seedForecastScenario,
  seedInvoice,
  seedMissionPhase,
  storedRecordVersion,
} from "@/testing/prisma"
import { FORECAST_TEST_TABLES } from "@/testing/test-tables"

import { findForecastForAdmin } from "./forecast"

const NOW = new Date("2027-03-15T12:00:00Z")

// La situation de départ du spec : janvier payé en février, février en attente.
async function seedStartingSituation() {
  await seedAccountingRate({
    validFrom: isoDayToDate("2026-01-01"),
    contributionRateBp: 2500,
    taxProvisionRateBp: 200,
    microCeilingCents: 8360000,
  })
  const { globex, opportunityId } = await seedClientMission()
  const phaseId = await seedMissionPhase(opportunityId, globex, {
    startDate: isoDayToDate("2027-01-01"),
    endDate: isoDayToDate("2027-06-30"),
    dailyRate: 600,
    soldDays: 100,
  })
  const invoice = { opportunityId, phaseId, contractorId: globex }
  await seedInvoice({
    ...invoice,
    number: "F202702-1",
    quantity: 17,
    issuedOn: isoDayToDate("2027-02-01"),
    paidOn: isoDayToDate("2027-02-20"),
  })
  await seedInvoice({
    ...invoice,
    ...invoiceOfRank(2),
    number: "F202703-2",
    quantity: 15,
    issuedOn: isoDayToDate("2027-03-02"),
  })
  return { opportunityId, phaseId, invoice }
}

async function yearOf(year: number, now: Date = NOW) {
  const { years } = await findForecastForAdmin(now)
  const found = years.find((candidate) => candidate.year === year)
  if (found === undefined) throw new Error(`Expected the year ${year}`)
  return found
}

const monthsOf = async (from: number, to: number): Promise<readonly ForecastMonth[]> =>
  (await yearOf(2027)).months.slice(from - 1, to)

const summary = ({ state, days, producedCents }: ForecastMonth) => ({ state, days, producedCents })

beforeEach(() => resetDatabase(FORECAST_TEST_TABLES))

describe("findForecastForAdmin", () => {
  it("reads one empty year without invoice, mission nor rate", async () => {
    const { years, scenarios } = await findForecastForAdmin(NOW)

    expect(years.map(({ year }) => year)).toEqual([2027])
    expect(years[0]?.months.map(summary)).toEqual(
      Array(12).fill({ state: null, days: 0, producedCents: 0 }),
    )
    expect(years[0]?.indicators).toEqual({
      collectedCents: 0,
      paidCount: 0,
      invoiceCount: 0,
      ratedCount: 0,
      producedCents: 0,
      projectedCents: 0,
      netCents: 0,
      partial: false,
      expectedTotalCents: 0,
      ceiling: null,
    })
    expect(years[0]?.ceilingCents).toBeNull()
    expect(scenarios).toEqual([])
  })

  it("reads what is produced, collected and expected month by month", async () => {
    await seedStartingSituation()

    const [january, february, , april] = await monthsOf(1, 4)

    expect(january).toMatchObject({
      state: "ENCAISSE",
      producedCents: 1020000,
      collectedCents: 0,
      clients: [{ name: "Acme" }],
    })
    expect(february).toMatchObject({
      state: "EN_ATTENTE",
      producedCents: 900000,
      collectedCents: 1020000,
      deductionsCents: 275400,
      netCents: 744600,
    })
    expect(april).toMatchObject({ collectedCents: 0, expectedCents: 1980000 })
  })

  it("projects the months to come from the mission phase", async () => {
    await seedStartingSituation()

    const months = await monthsOf(3, 12)

    expect(months.slice(0, 4).map(summary)).toEqual([
      { state: "PROJETE", days: 18, producedCents: 1080000 },
      { state: "PROJETE", days: 17, producedCents: 1020000 },
      { state: "PROJETE", days: 16.5, producedCents: 990000 },
      { state: "PROJETE", days: 17, producedCents: 1020000 },
    ])
    expect(months.slice(4).map(summary)).toEqual(
      Array(6).fill({ state: null, days: 0, producedCents: 0 }),
    )
    expect(months.every((month) => month.adjustable)).toBe(true)
  })

  it("replaces the projection of an adjusted month and expects it the month after", async () => {
    await seedStartingSituation()
    await seedForecastAdjustment()

    const [january, , , april, may] = await monthsOf(1, 5)

    expect(april).toMatchObject({
      days: 12,
      producedCents: 780000,
      adjustment: { days: 12, dailyRate: 650, notes: null },
      suggestion: { days: 17, dailyRate: 600 },
    })
    expect(may?.expectedCents).toBe(780000)
    expect(january).toMatchObject({ adjustable: false, adjustment: null })
  })

  it("measures the collected and expected amounts against the ceiling", async () => {
    await seedStartingSituation()

    const { indicators, ceilingCents, cumulative } = await yearOf(2027)

    expect(ceilingCents).toBe(8360000)
    expect(indicators).toMatchObject({
      producedCents: 6030000,
      projectedCents: 4110000,
      collectedCents: 1020000,
      expectedTotalCents: 6030000,
      paidCount: 1,
      ceiling: { tone: "success" },
    })
    expect(Math.round((indicators.ceiling?.share ?? 0) * 100)).toBe(72)
    expect(cumulative.at(-1)).toMatchObject({
      producedCents: 6030000,
      collectedCents: 6030000,
    })
  })

  it("keeps projecting the current month until its report is sent", async () => {
    const { opportunityId, phaseId } = await seedStartingSituation()
    const reportId = await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-03-01"),
      workedDays: 9,
    })

    const [draft] = await monthsOf(3, 3)
    await prisma.activityReport.update({
      where: { id: reportId },
      data: { sentAt: isoDayToDate("2027-03-15") },
    })
    const [sent] = await monthsOf(3, 3)

    expect(draft).toMatchObject({
      state: "PROJETE",
      days: 18,
      producedCents: 1080000,
      projectedCents: 1080000,
      adjustable: true,
    })
    expect(sent).toMatchObject({
      state: "A_FACTURER",
      days: 9,
      producedCents: 540000,
      projectedCents: 0,
      adjustable: false,
    })
  })

  it("shows a past year without projection", async () => {
    const { invoice } = await seedStartingSituation()
    await seedInvoice({
      ...invoice,
      month: isoDayToDate("2026-11-01"),
      number: "F202611-3",
      quantity: 10,
      issuedOn: isoDayToDate("2026-11-30"),
      paidOn: isoDayToDate("2026-12-28"),
    })
    await seedForecastAdjustment({ month: isoDayToDate("2026-12-01") })

    const { months, indicators } = await yearOf(2026)

    expect(indicators).toMatchObject({
      producedCents: 600000,
      projectedCents: 0,
      collectedCents: 600000,
      expectedTotalCents: 600000,
    })
    expect(months.filter((month) => month.adjustable || month.expectedCents > 0)).toEqual([])
    expect(months.at(-1)).toMatchObject({ state: null, days: 0, adjustment: null })
  })

  it("opens the new year on the first of January and reads scenarios for the next one", async () => {
    await seedStartingSituation()
    const first = await seedForecastScenario()
    const second = await seedForecastScenario({ name: "Cinq jours par semaine", daysPerWeek: 5 })
    const version = await storedRecordVersion(
      prisma.forecastScenario.findUniqueOrThrow({ where: { id: first } }),
    )

    const { today, years, scenarios } = await findForecastForAdmin(new Date("2027-12-31T23:30:00Z"))

    expect(today).toEqual(isoDayToDate("2028-01-01"))
    expect(years.map(({ year }) => year)).toEqual([2028, 2027])
    expect(scenarios.map(({ id }) => id)).toEqual([first, second])
    expect(scenarios[0]).toMatchObject({
      version,
      name: "Trois jours par semaine",
      figures: {
        year: 2029,
        days: 116,
        revenueCents: 6960000,
        levies: {
          rateBp: 2700,
          contributionsCents: 1740000,
          taxCents: 139200,
          monthlyNetCents: 423400,
        },
      },
    })
  })
})
