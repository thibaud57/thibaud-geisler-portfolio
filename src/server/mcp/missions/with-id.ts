import "server-only"

import { ok, type DomainResult } from "@/server/result"

// Les fonctions de domaine qui rendent `true` répondent à l'agent par l'id de la fiche écrite.
export const withId = <Id extends string, E extends { code: string }>(
  result: DomainResult<unknown, E>,
  id: Id,
): DomainResult<{ id: Id }, E> => (result.ok ? ok({ id }) : result)
