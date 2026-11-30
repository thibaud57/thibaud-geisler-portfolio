export interface IdempotencyKeys {
  /** Clé de la demande : la même à chaque appel, jusqu'à `forget`. */
  keyFor: (scope: string) => string
  /** La demande a abouti : la prochaine demande de ce périmètre est une nouvelle demande. */
  forget: (scope: string) => void
}

/**
 * Une clé par demande, gardée jusqu'à son succès : un délai dépassé laisse un run chez agent-os que seul un
 * nouvel essai de la même clé rejoue (et enregistre), un essai sous une autre clé le dupliquerait.
 */
export function createIdempotencyKeys(
  generate: () => string = () => crypto.randomUUID(),
): IdempotencyKeys {
  // Mutable par nature : l'état est la mémoire des demandes en attente d'un succès
  const keys = new Map<string, string>()

  return {
    keyFor: (scope) => {
      const known = keys.get(scope)
      if (known !== undefined) return known

      const key = generate()
      keys.set(scope, key)
      return key
    },
    forget: (scope) => {
      keys.delete(scope)
    },
  }
}
