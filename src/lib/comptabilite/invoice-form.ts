import type { InvoiceUnit } from "@/generated/prisma/client"
import { dateOnlyToLocal } from "@/lib/date-time"
import type { ActivityReportId } from "@/lib/ids"
import type { AdminInvoice, AdminReportToInvoice } from "@/server/queries/comptabilite"

// Les champs contrôlés : ceux qu'un autre champ pré-remplit ou relit.
export interface InvoiceValue {
  readonly issuedOn: Date | undefined
  readonly paidOn: Date | undefined
  readonly unit: InvoiceUnit
  readonly quantity: string
  readonly dailyRate: string
}

// Le serveur lit un pourcentage et des euros, la base garde des points de base et des centimes.
export const hundredths = (value: number | null): string =>
  value === null ? "" : String(value / 100)

// À l'heure, le CRA compte des jours : la quantité se saisit.
export const quantityOf = (
  unit: InvoiceUnit,
  invoice: AdminInvoice | null,
  report: AdminReportToInvoice | undefined,
): string => {
  if (invoice) return unit === invoice.unit ? String(invoice.quantity) : ""
  return report && unit === "JOUR" ? String(report.workedDays) : ""
}

// Ce qui empêche une création : le CRA imposé a disparu, ou il n'en reste aucun à proposer.
export function unavailableReason(
  reports: readonly AdminReportToInvoice[],
  lockedReportId: ActivityReportId | undefined,
): string | null {
  if (lockedReportId) {
    return reports.some((report) => report.id === lockedReportId)
      ? null
      : "Ce CRA n'est plus à facturer, rechargez la page"
  }
  return reports.length > 0 ? null : "Aucun CRA sans facture"
}

export function initialValue(
  invoice: AdminInvoice | null,
  report: AdminReportToInvoice | undefined,
): InvoiceValue {
  if (invoice) {
    return {
      issuedOn: dateOnlyToLocal(invoice.issuedOn),
      paidOn: invoice.paidOn ? dateOnlyToLocal(invoice.paidOn) : undefined,
      unit: invoice.unit,
      quantity: String(invoice.quantity),
      dailyRate: String(invoice.dailyRate),
    }
  }
  return {
    issuedOn: undefined,
    paidOn: undefined,
    unit: "JOUR",
    quantity: quantityOf("JOUR", null, report),
    dailyRate: report ? String(report.dailyRate) : "",
  }
}
