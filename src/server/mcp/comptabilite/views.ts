import "server-only"

import type { DatedRate } from "@/lib/comptabilite/accounting-rates"
import type { InvoiceDeductions } from "@/lib/comptabilite/invoice-amounts"
import type { DeclarationRow, UrssafRow, VatRow } from "@/lib/comptabilite/declaration-views"
import type { DeclarationStatus } from "@/lib/comptabilite/declarations"
import type { PeriodKey } from "@/lib/comptabilite/period-ids"
import { assertNever } from "@/lib/assert-never"
import { toMonthValue } from "@/lib/crm/opportunities"
import { withDays } from "@/server/mcp/day-fields"
import { fromHundredths, fromNullableHundredths } from "@/server/mcp/hundredths"
import type {
  AdminAccountingRate,
  AdminInvoice,
  AdminPurchase,
} from "@/server/queries/comptabilite"
import type { CompanyRef } from "@/server/queries/company-ref"

// Ce que les outils rendent : montants en euros, taux en pourcentage, jours en AAAA-MM-JJ, jamais la clé de fichier ni la version de l'écran.

const companyView = ({ id, name }: CompanyRef) => ({ id, name })

const rateValuesView = (rate: DatedRate) => ({
  ...withDays({ validFrom: rate.validFrom }, ["validFrom"]),
  contributionRate: fromHundredths(rate.contributionRateBp),
  withAcre: rate.withAcre,
  taxProvisionRate: fromHundredths(rate.taxProvisionRateBp),
})

export const accountingRateView = (rate: AdminAccountingRate) => ({
  id: rate.id,
  ...rateValuesView(rate),
  microCeiling: fromNullableHundredths(rate.microCeilingCents),
})

function deductionsView(deductions: InvoiceDeductions) {
  switch (deductions.kind) {
    case "rate_missing":
      return deductions
    case "computed":
      return {
        kind: deductions.kind,
        contributions: fromHundredths(deductions.contributionsCents),
        netAfterContributions: fromHundredths(deductions.netAfterContributionsCents),
        taxProvision: fromHundredths(deductions.taxProvisionCents),
        net: fromHundredths(deductions.netCents),
      }
    default:
      return assertNever(deductions)
  }
}

export function invoiceSummaryView(invoice: AdminInvoice) {
  const { amounts } = invoice
  return {
    ...withDays(
      {
        id: invoice.id,
        number: invoice.number,
        missionId: invoice.opportunityId,
        issuedOn: invoice.issuedOn,
        dueOn: invoice.dueOn,
        paidOn: invoice.paidOn,
        status: invoice.status,
        unit: invoice.unit,
        quantity: invoice.quantity,
        dailyRate: invoice.dailyRate,
      },
      ["issuedOn", "dueOn", "paidOn"],
    ),
    month: toMonthValue(invoice.month),
    vatRate: fromNullableHundredths(invoice.vatRateBp),
    amounts: {
      ht: fromHundredths(amounts.htCents),
      vat: fromHundredths(amounts.vatCents),
      ttc: fromNullableHundredths(amounts.ttcCents),
      deductions: deductionsView(amounts.deductions),
    },
    contractor: companyView(invoice.contractor),
    client: invoice.client && companyView(invoice.client),
  }
}

export const invoiceView = (invoice: AdminInvoice) => ({
  ...invoiceSummaryView(invoice),
  hourlyRate: fromNullableHundredths(invoice.amounts.hourlyRateCents),
  vatBase: fromNullableHundredths(invoice.vatBaseCents),
  appliedRate: invoice.appliedRate && rateValuesView(invoice.appliedRate),
  phase: { id: invoice.phaseId, label: invoice.phaseLabel },
  notes: invoice.notes,
  fileName: invoice.file?.fileName ?? null,
})

export function purchaseSummaryView(purchase: AdminPurchase) {
  return {
    ...withDays(
      {
        id: purchase.id,
        label: purchase.label,
        supplier: purchase.supplier,
        invoiceNumber: purchase.invoiceNumber,
        category: purchase.category,
        vatKind: purchase.vatKind,
        professionalShare: purchase.professionalShare,
        status: purchase.status,
        attached: purchase.attached,
        issuedOn: purchase.issuedOn,
        paidOn: purchase.paidOn,
        vatPeriod: purchase.vatPeriod,
        // Le nom de la dépense reste au domaine finances, qu'une clé peut ne pas porter.
        expenseId: purchase.expense?.id ?? null,
      },
      ["issuedOn", "paidOn"],
    ),
    ht: fromHundredths(purchase.htCents),
    vat: fromHundredths(purchase.vatCents),
    ttc: fromHundredths(purchase.ttcCents),
    recoverable: fromHundredths(purchase.recoverableCents),
  }
}

export const purchaseView = (purchase: AdminPurchase) => ({
  ...purchaseSummaryView(purchase),
  notes: purchase.notes,
  fileName: purchase.file?.fileName ?? null,
})

// `label` : le nom de la période, que l'agent recopie pour effacer sa fiche.
export type ListedPeriod<R extends DeclarationRow> = R & {
  readonly id: PeriodKey
  readonly label: string
  readonly status: DeclarationStatus
}

const periodView = ({
  id,
  label,
  status,
  rowStatus,
  dueOn,
  invoices,
  record,
}: ListedPeriod<DeclarationRow>) => ({
  id,
  label,
  status,
  overdue: rowStatus === "EN_RETARD",
  ...withDays({ dueOn }, ["dueOn"]),
  invoices,
  record: record && {
    ...withDays({ declaredOn: record.declaredOn, debitedOn: record.debitedOn }, [
      "declaredOn",
      "debitedOn",
    ]),
    notes: record.notes,
    fileName: record.file?.fileName ?? null,
  },
})

export const urssafPeriodView = (period: ListedPeriod<UrssafRow>) => ({
  ...periodView(period),
  month: toMonthValue(period.month),
  revenue: period.revenueEuros,
  contributions: period.contributions,
  appliedRate: period.appliedRate && {
    contributionRate: fromHundredths(period.appliedRate.contributionRateBp),
    withAcre: period.appliedRate.withAcre,
  },
  drift: period.drift && { currentRevenue: period.drift.currentRevenueEuros },
})

export const vatPeriodView = (period: ListedPeriod<VatRow>) => ({
  ...periodView(period),
  kind: period.kind,
  ...withDays({ periodStart: period.periodStart, periodEnd: period.periodEnd }, [
    "periodStart",
    "periodEnd",
  ]),
  base: fromHundredths(period.baseCents),
  collected: fromHundredths(period.collectedCents),
  selfAssessed: fromHundredths(period.selfAssessedCents),
  selfAssessedBase: fromHundredths(period.selfAssessedBaseCents),
  purchaseVat: fromHundredths(period.purchaseVatCents),
  equipmentVat: fromHundredths(period.equipmentCents),
  lateVat: fromHundredths(period.lateCents),
  otherDeductible: fromNullableHundredths(period.otherDeductibleCents),
  deductible: fromNullableHundredths(period.deductibleCents),
  deposit: fromNullableHundredths(period.depositCents),
  depositsImputed: fromHundredths(period.depositsImputedCents),
  payable: fromHundredths(period.payableCents),
  purchases: period.purchases,
  drift: period.drift && {
    currentBase: fromHundredths(period.drift.currentBaseCents),
    currentCollected: fromHundredths(period.drift.currentCollectedCents),
    currentSelfAssessed: fromHundredths(period.drift.currentSelfAssessedCents),
    currentPurchaseVat: fromHundredths(period.drift.currentPurchaseVatCents),
  },
})
