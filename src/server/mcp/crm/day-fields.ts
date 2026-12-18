import { z } from "zod"

import type { SignalType } from "@/generated/prisma/client"
import { toMonthValue } from "@/lib/crm/opportunities"
import { signalFreshness } from "@/lib/crm/signals"
import { zonedIsoInstant } from "@/lib/date-time"
import { recordFromKeys } from "@/lib/record-from-keys"
import { START_MONTH_PATTERN, startMonthToDate } from "@/lib/schemas/opportunity"
import { instantOf } from "@/lib/schemas/prospecting-action"
import { withDays, zonedDay } from "@/server/mcp/day-fields"

// Instant avec décalage (ISO 8601) lu comme une `Date`.
export const instantDate = (error: string, description?: string) => {
  const instant = instantOf(error)
  return z.codec(description === undefined ? instant : instant.describe(description), z.date(), {
    decode: (value) => new Date(value),
    encode: zonedIsoInstant,
  })
}

export const ZONED_DAY = zonedDay()

const monthOf = (date: Date | null): string | null => date && toMonthValue(date)

// Le mois sort comme il entre : un instant relu puis réécrit serait refusé par le schéma d'entrée.
export const withMonths = <K extends string, T extends Record<K, Date | null>>(
  row: T,
  keys: readonly K[],
): Omit<T, K> & Record<K, string | null> => ({
  ...row,
  ...recordFromKeys(keys, (key) => monthOf(row[key])),
})

// Le champ de mois d'un outil : `YYYY-MM` lu comme le premier jour du mois, `null` l'efface ; la description arrive au modèle.
// La description se pose sur le `nullable`, comme avant le codec : ailleurs, le JSON Schema de l'agent change de forme.
export const monthField = (example: string, description: string) =>
  z
    .codec(
      z
        .string()
        .trim()
        .regex(START_MONTH_PATTERN, `Expected a month as YYYY-MM (e.g. ${example}).`),
      z.date(),
      { decode: startMonthToDate, encode: toMonthValue },
    )
    .nullable()
    .describe(description)

export const withMonth = <T extends { startMonth: Date | null }>(row: T) =>
  withMonths(row, ["startMonth"])

// La fraîcheur se calcule à la lecture, avec le `now` de l'appel : jamais stockée.
export const withSignalFacts =
  (now: Date) =>
  <T extends { type: SignalType; occurredOn: Date }>(signal: T) => ({
    ...withDays(signal, ["occurredOn"]),
    freshness: signalFreshness(signal, now),
  })
