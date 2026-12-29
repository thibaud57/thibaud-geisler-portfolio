import { tz, TZDate } from "@date-fns/tz"
import { capitalize } from "@/lib/text"

export function timeOf(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

export const dateOrNull = (iso: string | null): Date | null => (iso === null ? null : new Date(iso))

// Accesseurs locaux : l'instant porte le décalage du navigateur, heure d'été comprise. Une chaîne « AAAA-MM-JJTHH:MM » sans décalage serait lue en UTC par le serveur.
export function toInstant(date: Date | undefined, time: string): string | null {
  if (!date || !/^\d{2}:\d{2}$/.test(time)) return null
  const hours = Number(time.slice(0, 2))
  const minutes = Number(time.slice(3, 5))
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes).toISOString()
}

// Les colonnes `@db.Date` sont à minuit UTC : date-fns compterait sinon dans le fuseau du runtime.
export const UTC = tz("UTC")

// Fuseau fixé : le rendu serveur (UTC) et l'hydratation navigateur doivent produire le même texte.
export const TIME_ZONE = "Europe/Paris"

const SHORT_DATE = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: TIME_ZONE,
})

const SHORT_TIME = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: TIME_ZONE,
})

export function formatShortDate(date: Date | null): string | null {
  if (!date) return null
  const day = String(date.getDate()).padStart(2, "0")
  const month = String(date.getMonth() + 1).padStart(2, "0")
  return `${day}/${month}/${date.getFullYear()}`
}

// Accesseurs locaux, pas toISOString() : le Calendar rend une Date à minuit local, la convertir en
// UTC avant de trancher décale le jour dès que le fuseau est en avance sur UTC (France l'été).
export function toIsoDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function formatShortInstantDate(date: Date): string
export function formatShortInstantDate(date: Date | null): string | null
export function formatShortInstantDate(date: Date | null): string | null {
  return date ? SHORT_DATE.format(date) : null
}

// Jour lu à Paris et non dans le fuseau du runtime : le serveur tourne en UTC, où minuit à Paris tombe la veille.
export function isSameZonedDay(a: Date, b: Date): boolean {
  return SHORT_DATE.format(a) === SHORT_DATE.format(b)
}

export function formatShortDateTime(date: Date): string
export function formatShortDateTime(date: Date | null): string | null
export function formatShortDateTime(date: Date | null): string | null {
  return date ? `${SHORT_DATE.format(date)} · ${SHORT_TIME.format(date)}` : null
}

// Minuit à Paris vaut heure inconnue (saisie ou import sans heure).
export function formatShortTimeOrNull(date: Date): string | null {
  const time = SHORT_TIME.format(date)
  return time === "00:00" ? null : time
}

export function formatShortDateAndTime(date: Date): string {
  const time = formatShortTimeOrNull(date)
  return time === null ? SHORT_DATE.format(date) : `${SHORT_DATE.format(date)} · ${time}`
}

export const earliest = (a: Date, b: Date): Date => (a < b ? a : b)
export const latest = (a: Date, b: Date): Date => (a > b ? a : b)

export const endsBeforeStart = (startsOn: Date | null, endsOn: Date | null): boolean =>
  startsOn !== null && endsOn !== null && endsOn < startsOn

export const DAY_MS = 86_400_000

// Du lundi au vendredi, fériés compris. `day` est à minuit UTC.
export const isWeekday = (day: Date): boolean => day.getUTCDay() !== 0 && day.getUTCDay() !== 6

// Une date sans heure (@db.Date) arrive à minuit UTC : son jour se lit avec les getters UTC, jamais dans le fuseau du runtime.
export function dateOnlyToLocal(dateOnly: Date): Date {
  return new Date(dateOnly.getUTCFullYear(), dateOnly.getUTCMonth(), dateOnly.getUTCDate())
}

// Inverse de `dateOnlyToLocal` : le jour choisi dans un `DatePicker`, en minuit UTC.
export function localToDateOnly(date: Date): Date {
  return isoDayToDate(toIsoDate(date))
}

// Colonne date : minuit UTC, relue en UTC pour ne pas reculer d'un jour à l'ouest de Greenwich.
const DATE_ONLY = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
})

export function formatDateOnly(dateOnly: Date): string
export function formatDateOnly(dateOnly: Date | null): string | null
export function formatDateOnly(dateOnly: Date | null): string | null {
  return dateOnly ? DATE_ONLY.format(dateOnly) : null
}

const DAY_MONTH_YEAR = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
})

// « 15 mai 2027 » d'une colonne `@db.Date`. `Intl` écrit « 1 mai » au lieu de « 1er mai ».
export const formatDayMonthYear = (dateColumn: Date): string =>
  DAY_MONTH_YEAR.format(dateColumn).replace(/^1 /, "1er ")

// Relu à Paris : une colonne date (minuit UTC) y tombe le même jour, donc dans le même mois.
const MONTH_YEAR = new Intl.DateTimeFormat("fr-FR", {
  month: "long",
  year: "numeric",
  timeZone: TIME_ZONE,
})

const LONG_DATE = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: TIME_ZONE,
})

export function formatLongDate(date: Date): string {
  return capitalize(LONG_DATE.format(date))
}

const YEAR = new Intl.DateTimeFormat("fr-FR", { year: "numeric", timeZone: TIME_ZONE })

export function formatYear(date: Date): string {
  return YEAR.format(date)
}

export function formatMonthYear(date: Date): string {
  return MONTH_YEAR.format(date)
}

// Avril, août et octobre s'élident.
const afterOf = (month: string): string => (/^[ao]/.test(month) ? `d'${month}` : `de ${month}`)

// « de septembre 2026 », « d'octobre 2026 ».
export function ofMonthYear(date: Date): string {
  return afterOf(formatMonthYear(date))
}

// « avr. 2022 » : une colonne `@db.Date` (minuit UTC) se lit en UTC pour garder son mois.
const SHORT_MONTH_YEAR = new Intl.DateTimeFormat("fr-FR", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

export function formatShortMonthYear(dateColumn: Date): string {
  return SHORT_MONTH_YEAR.format(dateColumn)
}

const MONTH = new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: TIME_ZONE })

export function formatMonth(date: Date): string {
  return MONTH.format(date)
}

// « de septembre », « d'octobre ».
export function ofMonth(date: Date): string {
  return afterOf(formatMonth(date))
}

const SHORT_MONTH = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" })

// « janv. » d'une colonne `@db.Date`.
export function formatShortMonth(dateColumn: Date): string {
  return SHORT_MONTH.format(dateColumn)
}

export function addUtcMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + months
  // Jour 0 du mois suivant : dernier jour du mois cible, qui borne le 31 d'un mois plus court.
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay)))
}

// Minuit UTC : la colonne `@db.Date` garde ce jour-là, quel que soit le fuseau du navigateur ou du runtime.
// L'aller-retour refuse aussi un jour impossible, que `Date` reporterait sans erreur (2026-02-31 → 3 mars).
export function isoDayToDate(isoDay: string): Date {
  const date = new Date(`${isoDay}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || dateColumnIsoDay(date) !== isoDay) {
    throw new Error(`Expected a day as YYYY-MM-DD, got "${isoDay}"`)
  }
  return date
}

// Inverse exact de `isoDayToDate` : le jour d'une colonne `@db.Date` se lit en UTC, jamais à Paris.
export function dateColumnIsoDay(dateColumn: Date): string {
  return dateColumn.toISOString().slice(0, 10)
}

// Jour `YYYY-MM-DD` d'un instant (colonne Timestamptz), lu à Paris : un minuit de Paris (`zonedDayStart`) y retrouve le jour saisi.
const ISO_DAY = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: TIME_ZONE,
})

export function zonedIsoDay(instant: Date): string {
  return ISO_DAY.format(instant)
}

// Le jour de Paris d'un instant, en minuit UTC : la valeur à écrire dans une colonne `@db.Date` pour « aujourd'hui ».
export function zonedToday(now: Date): Date {
  return isoDayToDate(zonedIsoDay(now))
}

// Le jour de Paris d'un instant, en minuit local : la valeur d'un `DatePicker`, qui lit et écrit en local.
export function localToday(now: Date): Date {
  return dateOnlyToLocal(zonedToday(now))
}

// L'heure de Paris de l'utilisateur, là où `toISOString` donne l'UTC.
export function zonedIsoInstant(instant: Date): string {
  return new TZDate(instant, TIME_ZONE).toISOString()
}

// Minuit de Paris, changement d'heure compris : additionner des multiples de DAY_MS décalerait d'une heure.
export function zonedDayStart(dateOnly: Date, offsetDays = 0): Date {
  return new Date(
    new TZDate(
      dateOnly.getUTCFullYear(),
      dateOnly.getUTCMonth(),
      dateOnly.getUTCDate() + offsetDays,
      0,
      0,
      TIME_ZONE,
    ).getTime(),
  )
}

// Même minuit, mais du jour qu'un instant occupe à Paris : 23 h 45 à Paris est déjà le lendemain en UTC.
export function zonedDayStartOf(instant: Date, offsetDays = 0): Date {
  const day = new TZDate(instant, TIME_ZONE)
  return new Date(
    new TZDate(
      day.getFullYear(),
      day.getMonth(),
      day.getDate() + offsetDays,
      0,
      0,
      TIME_ZONE,
    ).getTime(),
  )
}

// Jours de calendrier, l'heure ignorée : une action de J-7 reste dans « 7 jours » quelle que soit l'heure de consultation. L'arrondi absorbe les journées de 23 h ou 25 h des changements d'heure.
export function calendarDaysBetween(a: Date, b: Date): number {
  const dayA = new Date(a.getFullYear(), a.getMonth(), a.getDate())
  const dayB = new Date(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round(Math.abs(dayA.getTime() - dayB.getTime()) / DAY_MS)
}

export function isWithinCalendarDays(a: Date, b: Date, days: number): boolean {
  return calendarDaysBetween(a, b) <= days
}

// La plus récente des dates saisies qui ne sont pas dans le futur (une date future est une saisie erronée), sinon null.
export function latestPastDate(dates: readonly (Date | null)[], now: Date): Date | null {
  const past = dates.filter((date): date is Date => date !== null && date <= now)
  return past.length === 0 ? null : new Date(Math.max(...past.map((date) => date.getTime())))
}
