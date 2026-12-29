import { invoiceDueOn } from "./invoices"

export interface DatedRate {
  readonly validFrom: Date
  readonly contributionRateBp: number
  readonly withAcre: boolean
  readonly taxProvisionRateBp: number
}

// Le plafond se saisit avec les taux, mais ne s'applique à aucune facture : `DatedRate` ne le porte pas.
export interface RateWithCeiling extends DatedRate {
  readonly microCeilingCents: number | null
}

export const ACCOUNTING_RATE_FIELD_LABELS = {
  validFrom: "À partir du",
  contributionRate: "Taux de cotisations",
  withAcre: "Réduction",
  taxProvisionRate: "Taux de provision",
  microCeiling: "Plafond micro",
} as const

export const WITH_ACRE_LABELS: Record<`${boolean}`, string> = {
  false: "Taux plein",
  true: "ACRE",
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
