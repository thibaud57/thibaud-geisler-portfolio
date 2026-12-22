const EUROS = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
})

export function formatEuros(amount: number): string {
  return EUROS.format(amount)
}

const EURO_CENTS = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
})

export function formatEuroCents(cents: number): string {
  return EURO_CENTS.format(cents / 100)
}

const BASIS_POINTS = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  maximumFractionDigits: 2,
})

export function formatBasisPoints(bp: number): string {
  return BASIS_POINTS.format(bp / 10000)
}
