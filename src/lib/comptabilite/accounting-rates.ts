import { invoiceDueOn } from "./invoices"

export interface DatedRate {
  readonly validFrom: Date
  readonly contributionRateBp: number
  readonly withAcre: boolean
  readonly taxProvisionRateBp: number
}

export const ACCOUNTING_RATE_FIELD_LABELS = {
  validFrom: "À partir du",
  contributionRate: "Taux de cotisations",
  withAcre: "Réduction",
  taxProvisionRate: "Taux de provision",
} as const

export const WITH_ACRE_LABELS: Record<`${boolean}`, string> = {
  false: "Taux plein",
  true: "Réduit par l'ACRE",
}

export function rateAt<T extends DatedRate>(rates: readonly T[], date: Date): T | null {
  return rates.reduce<T | null>(
    (latest, rate) =>
      rate.validFrom <= date && (latest === null || rate.validFrom > latest.validFrom)
        ? rate
        : latest,
    null,
  )
}

// Les cotisations se doivent sur l'encaissé ; tant que rien n'est reçu, l'échéance en tient lieu.
export function rateDateOf(invoice: {
  readonly issuedOn: Date
  readonly paidOn: Date | null
}): Date {
  return invoice.paidOn ?? invoiceDueOn(invoice.issuedOn)
}
