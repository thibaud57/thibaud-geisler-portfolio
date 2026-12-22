import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { workstreamIdSchema, type OpportunityId, type WorkstreamId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { isPrismaError } from "@/lib/server-utils"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

export type WorkstreamLinkError =
  NotFound | { code: "self_link" } | { code: "link_other_mission" } | { code: "already_linked" }

type LinkResult = Promise<DomainResult<true, WorkstreamLinkError>>
type UnlinkResult = Promise<DomainResult<true, NotFound>>

// Comparaison par point de code, comme le `CHECK` de la table (collation "C") : l'ordre de la base et celui du code ne divergent jamais.
function sortPair(a: WorkstreamId, b: WorkstreamId): { aId: WorkstreamId; bId: WorkstreamId } {
  return a < b ? { aId: a, bId: b } : { aId: b, bId: a }
}

// Lecture des deux chantiers puis insert, sans verrou : seule leur suppression défait le lien, la clé étrangère l'attrape.
export async function linkWorkstreams(a: WorkstreamId, b: WorkstreamId): LinkResult {
  if (a === b) return fail({ code: "self_link" })
  const pair = sortPair(a, b)

  const rows = await prisma.workstream.findMany({
    where: { id: { in: [pair.aId, pair.bId] } },
    select: { opportunityId: true },
  })
  if (rows.length < 2) return fail({ code: "not_found" })
  if (rows[0]?.opportunityId !== rows[1]?.opportunityId) {
    return fail({ code: "link_other_mission" })
  }

  try {
    await prisma.workstreamLink.create({ data: pair })
    return ok(true)
  } catch (err) {
    // Seule unicité de la table : le couple trié, donc la paire inversée compte aussi.
    if (isPrismaError(err, "P2002")) return fail({ code: "already_linked" })
    // Un chantier supprimé entre la lecture et l'insert.
    if (isPrismaError(err, "P2003")) return fail({ code: "not_found" })
    throw err
  }
}

export interface LinkChanges {
  readonly added: readonly WorkstreamId[]
  readonly removed: readonly WorkstreamId[]
}

// Les liens changés par le formulaire du chantier, dans sa transaction. Un chantier disparu ou d'une autre mission est
// ignoré, un lien déjà posé ou déjà défait aussi : l'état voulu est atteint.
export async function writeLinkChanges(
  tx: Prisma.TransactionClient,
  id: WorkstreamId,
  opportunityId: OpportunityId,
  { added, removed }: LinkChanges,
): Promise<void> {
  if (removed.length > 0) {
    await tx.workstreamLink.deleteMany({
      where: { OR: removed.map((other) => sortPair(id, other)) },
    })
  }
  if (added.length === 0) return

  const others = await tx.workstream.findMany({
    where: { id: { in: added.filter((other) => other !== id) }, opportunityId },
    select: { id: true },
  })
  await tx.workstreamLink.createMany({
    data: others.map((other) => sortPair(id, workstreamIdSchema.parse(other.id))),
    skipDuplicates: true,
  })
}

export async function unlinkWorkstreams(a: WorkstreamId, b: WorkstreamId): UnlinkResult {
  const { count } = await prisma.workstreamLink.deleteMany({ where: sortPair(a, b) })
  return count === 0 ? fail({ code: "not_found" }) : ok(true)
}
