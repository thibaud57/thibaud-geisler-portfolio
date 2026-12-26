import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { forecastScenarioIdSchema } from "@/lib/ids"
import type { ForecastAdjustmentInput, ForecastScenarioInput } from "@/lib/schemas/forecast"
import { TODAY } from "@/testing/finances"
import {
  invoiceOfRank,
  prisma,
  resetDatabase,
  seedActivityReport,
  seedClientPhase,
  seedForecastScenario,
  storedRecordVersion,
} from "@/testing/prisma"
import { FORECAST_TEST_TABLES } from "@/testing/test-tables"

import {
  createForecastScenario,
  deleteForecastAdjustment,
  deleteForecastScenario,
  saveForecastAdjustment,
  updateForecastScenario,
} from "./forecast"

const adjustment = (overrides: Partial<ForecastAdjustmentInput> = {}): ForecastAdjustmentInput => ({
  days: 12,
  dailyRate: 650,
  notes: null,
  ...overrides,
})

const scenario = (overrides: Partial<ForecastScenarioInput> = {}): ForecastScenarioInput => ({
  name: "Quatre jours par semaine",
  daysPerWeek: 4,
  dailyRate: 650,
  workingDays: 218,
  leaveDays: 25,
  notes: null,
  ...overrides,
})

const storedAdjustments = () =>
  prisma.forecastAdjustment.findMany({
    select: { month: true, days: true, dailyRate: true, notes: true },
  })

const storedScenario = (id: string) => prisma.forecastScenario.findUniqueOrThrow({ where: { id } })

beforeEach(() => resetDatabase(FORECAST_TEST_TABLES))

describe("saveForecastAdjustment", () => {
  it("writes, replaces then deletes an adjustment", async () => {
    const april = isoDayToDate("2027-04-01")

    const written = await saveForecastAdjustment(april, adjustment(), TODAY)
    const afterWrite = await storedAdjustments()
    const replaced = await saveForecastAdjustment(
      isoDayToDate("2027-04-18"),
      adjustment({ days: 0, notes: "Congés" }),
      TODAY,
    )
    const afterReplace = await storedAdjustments()
    const deleted = await deleteForecastAdjustment(isoDayToDate("2027-04-30"))

    expect([written, replaced, deleted]).toEqual(Array(3).fill({ ok: true, value: true }))
    expect(afterWrite).toEqual([{ month: april, days: 12, dailyRate: 650, notes: null }])
    expect(afterReplace).toEqual([{ month: april, days: 0, dailyRate: 650, notes: "Congés" }])
    expect(await storedAdjustments()).toEqual([])
  })

  it.each([
    ["a past month", "2027-02-01"],
    ["another year", "2028-04-01"],
    ["an invoiced month", "2027-04-01"],
    ["a month with a report to invoice", "2027-05-01"],
  ])("refuses a past month, another year or an invoiced month: %s", async (_case, day) => {
    const { opportunityId, phaseId, invoice } = await seedClientPhase()
    await invoice(invoiceOfRank(4))
    await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-05-01"),
      sentAt: TODAY,
    })

    const result = await saveForecastAdjustment(isoDayToDate(day), adjustment(), TODAY)

    expect(result).toEqual({ ok: false, error: { code: "month_not_adjustable" } })
    expect(await storedAdjustments()).toEqual([])
  })

  it("accepts the current month while its report is still a draft", async () => {
    const { opportunityId, phaseId } = await seedClientPhase()
    await seedActivityReport(opportunityId, phaseId, { month: isoDayToDate("2027-03-01") })

    const result = await saveForecastAdjustment(isoDayToDate("2027-03-01"), adjustment(), TODAY)

    expect(result).toEqual({ ok: true, value: true })
  })
})

describe("forecast scenarios", () => {
  it("creates, updates and deletes a scenario", async () => {
    const input = scenario()

    const created = await createForecastScenario(input)
    const stored = await prisma.forecastScenario.findFirstOrThrow()
    const id = forecastScenarioIdSchema.parse(stored.id)
    const version = await storedRecordVersion(storedScenario(id))
    const updated = await updateForecastScenario(id, scenario({ leaveDays: 30 }), version)
    const afterUpdate = await storedScenario(id)
    const deleted = await deleteForecastScenario(id)

    expect(created).toEqual({ ok: true, value: { id } })
    expect(stored).toMatchObject(input)
    expect(updated).toEqual({ ok: true, value: { id } })
    expect(afterUpdate).toMatchObject(scenario({ leaveDays: 30 }))
    expect(deleted).toEqual({ ok: true, value: true })
    expect(await prisma.forecastScenario.count()).toBe(0)
  })

  it("refuses a stale scenario", async () => {
    const id = await seedForecastScenario()
    const version = await storedRecordVersion(storedScenario(id))
    await updateForecastScenario(id, scenario())

    const result = await updateForecastScenario(id, scenario({ dailyRate: 700 }), version)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedScenario(id)).dailyRate).toBe(650)
  })
})
