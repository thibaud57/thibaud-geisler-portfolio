import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { isReportToInvoice } from "@/lib/comptabilite/invoices"
import { isAdjustableMonth } from "@/lib/finances/forecast"
import { forecastScenarioIdSchema, type ForecastScenarioId } from "@/lib/ids"
import { MISSION_OPPORTUNITY_WHERE } from "@/lib/missions/missions"
import { monthBounds } from "@/lib/missions/phases"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { ForecastAdjustmentInput, ForecastScenarioInput } from "@/lib/schemas/forecast"
import { writeItem } from "@/server/missions/workstream-writes"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

export interface ForecastAdjustmentError {
  code: "month_not_adjustable"
}
export type ForecastScenarioError = NotFound | StaleError

// Relu sur le seul mois visé, ni toutes les factures ni tous les CRA.
async function isStillAdjustable(
  tx: Prisma.TransactionClient,
  month: Date,
  today: Date,
): Promise<boolean> {
  const invoices = await tx.invoice.findMany({ where: { month }, select: { id: true } })
  const reports = await tx.activityReport.findMany({
    where: { month, opportunity: MISSION_OPPORTUNITY_WHERE },
    select: { month: true, workedDays: true, sentAt: true },
  })
  return isAdjustableMonth(month, today, {
    invoices,
    // Aucun CRA à dire facturé : une facture du mois suffit déjà au refus.
    reports: reports.filter((report) => isReportToInvoice(report, false, today)),
  })
}

export function saveForecastAdjustment(
  month: Date,
  input: ForecastAdjustmentInput,
  today: Date,
): Promise<DomainResult<true, ForecastAdjustmentError>> {
  const { startDate } = monthBounds(month)
  return prisma.$transaction(async (tx): Promise<DomainResult<true, ForecastAdjustmentError>> => {
    if (!(await isStillAdjustable(tx, startDate, today))) {
      return fail({ code: "month_not_adjustable" })
    }
    await tx.forecastAdjustment.upsert({
      where: { month: startDate },
      create: { ...input, month: startDate },
      update: input,
    })
    return ok(true)
  })
}

export function deleteForecastAdjustment(month: Date): Promise<DomainResult<true, NotFound>> {
  const { startDate } = monthBounds(month)
  return writeItem(() => prisma.forecastAdjustment.delete({ where: { month: startDate } }))
}

export async function createForecastScenario(
  input: ForecastScenarioInput,
): Promise<DomainResult<{ id: ForecastScenarioId }, ForecastScenarioError>> {
  const created = await prisma.forecastScenario.create({ data: input, select: { id: true } })
  return ok({ id: forecastScenarioIdSchema.parse(created.id) })
}

export function updateForecastScenario(
  id: ForecastScenarioId,
  input: ForecastScenarioInput,
  expectedVersion?: string,
): Promise<DomainResult<{ id: ForecastScenarioId }, ForecastScenarioError>> {
  return prisma.$transaction(
    async (tx): Promise<DomainResult<{ id: ForecastScenarioId }, ForecastScenarioError>> => {
      await lockRow(tx, "ForecastScenario", id)
      const stored = await tx.forecastScenario.findUnique({
        where: { id },
        select: { updatedAt: true },
      })
      const version = checkRowVersion(stored, expectedVersion)
      if (!version.ok) return version
      if (!stored) return fail({ code: "not_found" })

      await tx.forecastScenario.update({ where: { id }, data: input })
      return ok({ id })
    },
  )
}

export function deleteForecastScenario(
  id: ForecastScenarioId,
): Promise<DomainResult<true, NotFound>> {
  return writeItem(() => prisma.forecastScenario.delete({ where: { id } }))
}
