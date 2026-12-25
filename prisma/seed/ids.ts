// Identifiants fixes : un second passage se reconnaît et ne fait rien
export const id = (n: number): string => `019b2c00-0000-7000-8000-${String(n).padStart(12, "0")}`

// Les identifiants sont optionnels dans les entrées Prisma : fixés ici, ils relient les lignes entre elles
export type WithId<T> = T & { id: string }

// Premier tag du seed : sa présence dit qu'un passage a déjà eu lieu
export const SEED_MARKER_TAG_ID = id(101)
export const PUBLISHER_ENTITY_ID = id(12)
export const PUBLISHER_ID = id(13)
