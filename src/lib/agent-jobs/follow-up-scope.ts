/** Portée d'une clé d'idempotence de suite ; les pièces sont triées, leur ordre dans la saisie ne fait pas une autre demande. */
export const followUpScope = (
  runId: string,
  text: string,
  attachmentIds: readonly string[],
): string => JSON.stringify([runId, text, attachmentIds.toSorted()])
