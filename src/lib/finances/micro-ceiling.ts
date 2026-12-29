import { rateAt, type RateWithCeiling } from "@/lib/comptabilite/accounting-rates"
import type { Tone } from "@/lib/tone"

export interface CeilingShare {
  readonly share: number
  readonly tone: Extract<Tone, "success" | "warning" | "destructive">
}

// Un taux saisi sans plafond ne fait pas oublier le dernier connu.
export function microCeilingCents(rates: readonly RateWithCeiling[], year: number): number | null {
  const withCeiling = rates.filter((rate) => rate.microCeilingCents !== null)
  return rateAt(withCeiling, new Date(Date.UTC(year, 11, 31)))?.microCeilingCents ?? null
}

function toneOf(share: number): CeilingShare["tone"] {
  if (share > 1) return "destructive"
  return share > 0.9 ? "warning" : "success"
}

export function ceilingShare(cents: number, ceilingCents: number | null): CeilingShare | null {
  if (ceilingCents === null) return null
  const share = cents / ceilingCents
  return { share, tone: toneOf(share) }
}
