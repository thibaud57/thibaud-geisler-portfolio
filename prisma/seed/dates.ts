// Toutes les dates du seed partent de `now` : une date écrite en dur vieillirait, ou tomberait dans le futur
import { tz } from "@date-fns/tz"
import { previousFriday } from "date-fns"

import { DAY_MS, zonedDayStart, zonedToday } from "@/lib/date-time"

const HOUR_MS = 3_600_000

export function seedDates(now: Date) {
  const today = zonedToday(now)
  // Jours d'une colonne `@db.Date` (minuit UTC), comptés en jours depuis aujourd'hui
  const day = (offset: number) => new Date(today.getTime() + offset * DAY_MS)
  // `month` compte en mois depuis le mois en cours, un `dayOfMonth` hors du mois déborde sur ses voisins
  const monthDay = (month: number, dayOfMonth: number) =>
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + month, dayOfMonth))
  // Vendredi déjà passé : celui d'aujourd'hui n'a pas encore sa revue
  // `getTime` : date-fns rend une `TZDate`, dont `toISOString` écrit un décalage
  const lastFriday = previousFriday(today, { in: tz("UTC") }).getTime()
  // Lundi au jeudi, le rythme de la mission en cours
  const workedDaysThisMonth = Array.from({ length: today.getUTCDate() }, (_, index) =>
    monthDay(0, index + 1).getUTCDay(),
  ).filter((weekday) => weekday >= 1 && weekday <= 4).length

  return {
    now,
    today,
    day,
    monthDay,
    monthStart: (month: number) => monthDay(month, 1),
    monthEnd: (month: number) => monthDay(month + 1, 0),
    // Instant d'un jour à l'heure de Paris donnée
    at: (date: Date, hour: number) => new Date(zonedDayStart(date).getTime() + hour * HOUR_MS),
    friday: (weeksAgo: number) => new Date(lastFriday - weeksAgo * 7 * DAY_MS),
    workedDaysThisMonth,
    // Premier mois du trimestre civil d'il y a trois trimestres : la mission terminée,
    // l'assujettissement à la TVA et le taux de cotisations en partent
    pastQuarterMonth: -(today.getUTCMonth() % 3) - 9,
  }
}

export type SeedDates = ReturnType<typeof seedDates>
