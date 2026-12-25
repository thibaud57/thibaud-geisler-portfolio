import { addUtcMonths } from "@/lib/date-time"

// Une échéance par mois depuis celui de `from`, comptée de janvier qui porte tout jour de prélèvement.
export function chargeDatesFrom(from: Date, chargeDay: number, count: number): readonly Date[] {
  const january = new Date(Date.UTC(from.getUTCFullYear(), 0, chargeDay))
  return Array.from({ length: count }, (_, offset) =>
    addUtcMonths(january, from.getUTCMonth() + offset),
  )
}
