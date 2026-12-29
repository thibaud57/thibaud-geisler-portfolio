import "server-only"

import { fail, type DomainResult, type NotFound } from "@/server/result"

export const STALE_MESSAGE = "The record changed since it was read: fetch it again, then retry."

export const COMPANY_NOT_FOUND_MESSAGE =
  "No company has this companyId (company_not_found). Find it with crm_search (entity company), or ask the owner for its id, then call the tool again."

// Refus que l'outil oppose avant toute écriture, son message allant tel quel à l'agent.
export interface Refused {
  readonly code: "refused"
  readonly message: string
}

export function checkedWrite<Input, V, E extends { code: string }>(
  input: Input,
  check: (input: Input) => string | null,
  write: (input: Input) => Promise<DomainResult<V, E>>,
): Promise<DomainResult<V, E | Refused>> {
  const message = check(input)
  return message === null
    ? write(input)
    : Promise.resolve(fail<Refused>({ code: "refused", message }))
}

// Le domaine attend la fiche entière et sa version : le patch se fusionne ici et c'est la fiche fusionnée qui se valide.
export async function mergedUpdate<Current, Input, V, E extends { code: string }>({
  read,
  merge,
  check = () => null,
  write,
}: {
  read: () => Promise<(Current & { version: string }) | null>
  merge: (current: Current) => Input
  // Absent quand l'entité n'a aucune règle croisée hors du domaine.
  check?: (input: Input) => string | null
  write: (input: Input, version: string) => Promise<DomainResult<V, E>>
}): Promise<DomainResult<V, E | NotFound | Refused>> {
  const record = await read()
  if (!record) return fail<NotFound>({ code: "not_found" })
  return checkedWrite(merge(record), check, (input) => write(input, record.version))
}
