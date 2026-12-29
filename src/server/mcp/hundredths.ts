import "server-only"

// La base compte en centimes et en points de base.
export const fromHundredths = (value: number) => value / 100
export const fromNullableHundredths = (value: number | null) =>
  value === null ? null : fromHundredths(value)
