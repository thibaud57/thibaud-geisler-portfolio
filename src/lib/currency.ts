const EUROS = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
})

// Un montant absent reste absent : la cellule, le détail ou le pied montre alors sa valeur vide.
export function formatEuros(amount: number): string
export function formatEuros(amount: number | null): string | null
export function formatEuros(amount: number | null): string | null {
  return amount === null ? null : EUROS.format(amount)
}

// Des centimes écrits à l'euro : les montants à reporter se lisent ainsi.
export const formatWholeEuros = (cents: number): string => formatEuros(cents / 100)

const EURO_CENTS = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
})

export function formatEuroCents(cents: number): string
export function formatEuroCents(cents: number | null): string | null
export function formatEuroCents(cents: number | null): string | null {
  return cents === null ? null : EURO_CENTS.format(cents / 100)
}

// À l'euro quand le montant est rond, au centime sinon : 18,50 € ne s'arrondit pas.
export const formatExactEuros = (cents: number): string =>
  cents % 100 === 0 ? formatWholeEuros(cents) : formatEuroCents(cents)

const BASIS_POINTS = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  maximumFractionDigits: 2,
})

export function formatBasisPoints(bp: number): string {
  return BASIS_POINTS.format(bp / 10000)
}
