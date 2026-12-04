const SECONDS_PER_MINUTE = 60
const DECIMAL_BELOW_SECONDS = 10

/** Durée d'une étape à l'échelle du fil : « 0,3 s », « 12 s », « 1 min 40 s ». */
export function formatStepDuration(durationMs: number): string {
  const seconds = durationMs / 1000
  if (seconds < DECIMAL_BELOW_SECONDS) {
    return `${String(Math.round(seconds * 10) / 10).replace(".", ",")} s`
  }

  const rounded = Math.round(seconds)
  const minutes = Math.floor(rounded / SECONDS_PER_MINUTE)
  const rest = rounded % SECONDS_PER_MINUTE
  if (minutes === 0) return `${rounded} s`
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`
}
