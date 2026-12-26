import "server-only"

import { zonedToday } from "@/lib/date-time"
import {
  cumulative,
  forecastIndicators,
  forecastYear,
  forecastYears,
  type ForecastInput,
  type ForecastMonth,
} from "@/lib/finances/forecast"
import { microCeilingCents } from "@/lib/finances/micro-ceiling"
import { scenarioFigures, type ScenarioFigures, type ScenarioLine } from "@/lib/finances/scenarios"
import { forecastScenarioIdSchema, type ForecastScenarioId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import {
  findAccountingRatesForAdmin,
  findInvoicesForAdmin,
  findReportsToInvoiceForAdmin,
} from "@/server/queries/comptabilite"
import { findForecastPhasesForAdmin } from "@/server/queries/missions"

export interface ForecastYear {
  readonly year: number
  readonly months: readonly ForecastMonth[]
  readonly ceilingCents: number | null
  readonly indicators: ReturnType<typeof forecastIndicators>
  readonly cumulative: ReturnType<typeof cumulative>
}

export interface AdminForecastScenario extends ScenarioLine {
  readonly id: ForecastScenarioId
  readonly version: string
  readonly name: string
  readonly notes: string | null
}

export interface ForecastData {
  readonly today: Date
  readonly years: readonly ForecastYear[]
  readonly scenarios: readonly (AdminForecastScenario & { readonly figures: ScenarioFigures })[]
}

const findForecastAdjustments = () =>
  prisma.forecastAdjustment.findMany({
    select: { month: true, days: true, dailyRate: true, notes: true },
  })

export async function findForecastScenarios(): Promise<readonly AdminForecastScenario[]> {
  const rows = await prisma.forecastScenario.findMany({
    select: {
      id: true,
      name: true,
      daysPerWeek: true,
      dailyRate: true,
      workingDays: true,
      leaveDays: true,
      notes: true,
      updatedAt: true,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })
  return rows.map(({ id, updatedAt, ...scenario }) => ({
    ...scenario,
    id: forecastScenarioIdSchema.parse(id),
    version: recordVersion([updatedAt]),
  }))
}

export async function findForecastScenarioLabel(id: ForecastScenarioId) {
  const row = await prisma.forecastScenario.findUnique({ where: { id }, select: { name: true } })
  return row && { label: row.name }
}

function toForecastYear(input: ForecastInput, year: number, today: Date): ForecastYear {
  const months = forecastYear(input, year, today)
  const ceilingCents = microCeilingCents(input.rates, year)
  return {
    year,
    months,
    ceilingCents,
    indicators: forecastIndicators(months, ceilingCents),
    cumulative: cumulative(months),
  }
}

export async function findForecastForAdmin(now: Date): Promise<ForecastData> {
  const today = zonedToday(now)
  const [{ invoices }, reports, rates, phases, adjustments, scenarios] = await Promise.all([
    findInvoicesForAdmin(now),
    findReportsToInvoiceForAdmin(now),
    findAccountingRatesForAdmin(),
    findForecastPhasesForAdmin(),
    findForecastAdjustments(),
    findForecastScenarios(),
  ])
  const input: ForecastInput = { invoices, reports, phases, adjustments, rates }
  return {
    today,
    years: forecastYears(input, today).map((year) => toForecastYear(input, year, today)),
    scenarios: scenarios.map((scenario) => ({
      ...scenario,
      figures: scenarioFigures(scenario, rates, today),
    })),
  }
}
