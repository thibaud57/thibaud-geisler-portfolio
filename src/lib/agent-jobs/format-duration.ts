const SECONDS_PER_MINUTE = 60
const MINUTES_PER_HOUR = 60
const DECIMAL_BELOW_SECONDS = 10

// Au-delà d'une heure, les secondes ne disent plus rien
const formatHours = (minutes: number): string => {
  const hours = Math.floor(minutes / MINUTES_PER_HOUR)
  const rest = minutes % MINUTES_PER_HOUR
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`
}

/** Durée d'une étape ou d'un run : « 0,3 s », « 12 s », « 1 min 40 s », « 1 h 42 ». */
export function formatStepDuration(durationMs: number): string {
  const seconds = durationMs / 1000
  if (seconds < DECIMAL_BELOW_SECONDS) {
    return `${String(Math.round(seconds * 10) / 10).replace(".", ",")} s`
  }

  const rounded = Math.round(seconds)
  const minutes = Math.floor(rounded / SECONDS_PER_MINUTE)
  const rest = rounded % SECONDS_PER_MINUTE
  if (minutes === 0) return `${rounded} s`
  if (minutes >= MINUTES_PER_HOUR) return formatHours(minutes)
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`
}
