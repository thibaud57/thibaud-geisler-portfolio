import "server-only"

export type ReadEntries<T> = Map<string, { readonly read: Promise<T>; readonly expiresAt: number }>

interface ReadStoreRules<T> {
  readonly ttlMs: number
  /** Faux : la valeur n'est rendue qu'à ceux qui l'attendaient, l'appel suivant relit. */
  readonly keeps: (value: T) => boolean
}

/** Des lectures gardées en mémoire par clé, `ttlMs` depuis leur réponse, celle en cours partagée par ses appelants. */
export function createReadStore<T>(entries: ReadEntries<T>, { ttlMs, keeps }: ReadStoreRules<T>) {
  return {
    read(key: string, load: () => Promise<T>): Promise<T> {
      const held = entries.get(key)
      if (held !== undefined && Date.now() < held.expiresAt) return held.read

      const read = load()
      entries.set(key, { read, expiresAt: Infinity })
      // Une clé oubliée pendant la lecture ne reprend pas son résultat.
      const settle = (kept: boolean) => {
        if (entries.get(key)?.read !== read) return
        if (kept) entries.set(key, { read, expiresAt: Date.now() + ttlMs })
        else entries.delete(key)
      }
      void read.then(
        (value) => {
          settle(keeps(value))
        },
        () => {
          settle(false)
        },
      )
      return read
    },
    forget(key: string): void {
      entries.delete(key)
    },
  }
}
