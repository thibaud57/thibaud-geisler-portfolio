import "server-only"

import { zonedToday } from "@/lib/date-time"
import { vitalMinimumCents } from "@/lib/finances/vital-minimum"
import {
  receivables,
  runwayMonths,
  setAside,
  thresholds,
  type SetAside,
  type SetAsideInput,
  type Threshold,
} from "@/lib/finances/treasury"
import { treasuryRows, treasuryTotals, type TreasuryRow } from "@/lib/finances/treasury-views"
import { findCompanyOptions, type CompanyOption } from "@/server/queries/companies"
import {
  currentUrssafMonth,
  currentVatPeriod,
  readDeclarationSources,
  urssafPeriodsFrom,
  vatPeriodsFrom,
  type DeclarationSources,
} from "@/server/queries/comptabilite"
import { findAdminBankAccounts, readBudgetSources } from "@/server/queries/finances"
import { findSignedPhasePeriodsForAdmin } from "@/server/queries/missions"

export interface TreasuryData {
  readonly today: Date
  readonly rows: readonly TreasuryRow[]
  readonly totals: ReturnType<typeof treasuryTotals>
  readonly setAside: SetAside
  readonly availableCents: number
  readonly vitalCents: number
  // Non arrondie ; nulle sans minimum vital.
  readonly runwayMonths: number | null
  readonly receivables: ReturnType<typeof receivables>
  readonly thresholds: readonly Threshold[]
  readonly companies: readonly CompanyOption[]
}

function setAsideInput(sources: DeclarationSources, today: Date): SetAsideInput {
  const { invoices, paidInvoices, rates, regime, purchases, urssafRecords, vatRecords } = sources
  const urssaf = { records: urssafRecords, invoices: paidInvoices, rates }
  const vat = { records: vatRecords, invoices: paidInvoices, purchases, regime }
  const { periods, regimeIncomplete } = vatPeriodsFrom(vat, today)
  return {
    invoices,
    urssafPeriods: urssafPeriodsFrom(urssaf, today),
    currentMonth: currentUrssafMonth(urssaf, today),
    vatPeriods: periods,
    currentVat: currentVatPeriod(vat, periods, today),
    vatRegimeIncomplete: regimeIncomplete,
  }
}

export async function findTreasuryForAdmin(now: Date): Promise<TreasuryData> {
  const today = zonedToday(now)
  const [sources, budget, accounts, signedPhases, companies] = await Promise.all([
    readDeclarationSources(now),
    readBudgetSources(),
    findAdminBankAccounts(),
    findSignedPhasePeriodsForAdmin(),
    findCompanyOptions(),
  ])
  const rows = treasuryRows(accounts, budget.placements)
  const totals = treasuryTotals(rows)
  const owed = setAside(setAsideInput(sources, today), today)
  // Le solde total compte déjà l'épargne de sécurité.
  const availableCents = totals.balanceCents - owed.totalCents
  const vitalCents = vitalMinimumCents(budget.expenses, budget.loans, today)
  const runway = runwayMonths(availableCents, vitalCents)
  const pending = receivables(sources.invoices, today)
  return {
    today,
    rows,
    totals,
    setAside: owed,
    availableCents,
    vitalCents,
    runwayMonths: runway,
    receivables: pending,
    thresholds: thresholds(
      {
        runwayMonths: runway,
        provisionCents: totals.provisionCents,
        setAsideCents: owed.totalCents,
        oldestLateDays: pending.oldestLateDays,
        signedPhases,
      },
      today,
    ),
    companies,
  }
}
