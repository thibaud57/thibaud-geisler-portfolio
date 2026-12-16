import "server-only"

import { isPrismaError, violatedConstraint } from "@/lib/server-utils"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

export type WorkstreamItemError = { code: "workstream_not_found" } | NotFound

// Pour une écriture qui ne vise qu'une ligne : son P2025 ne vient que de cette ligne absente.
export async function notFoundOnMissing<T>(
  run: () => Promise<T>,
): Promise<DomainResult<T, NotFound>> {
  try {
    return ok(await run())
  } catch (err) {
    if (isPrismaError(err, "P2025")) return fail({ code: "not_found" })
    throw err
  }
}

// Instruction seule, sans version ni verrou : l'admin et un agent sur le même élément aboutissent au même état.
export function writeItem(write: () => Promise<unknown>): Promise<DomainResult<true, NotFound>> {
  return notFoundOnMissing(async () => {
    await write()
    return true as const
  })
}

export async function createItem<Id>(
  create: () => Promise<{ id: string }>,
  parseId: (raw: string) => Id,
): Promise<DomainResult<{ id: Id }, WorkstreamItemError>> {
  try {
    const created = await create()
    return ok({ id: parseId(created.id) })
  } catch (err) {
    // Clé étrangère en `<Table>_<col>_fkey` : seul le chantier disparu la viole ici.
    if (isPrismaError(err, "P2003") && violatedConstraint(err)?.includes("workstreamId")) {
      return fail({ code: "workstream_not_found" })
    }
    throw err
  }
}
