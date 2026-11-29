import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { candidateRetentionCutoff } from "@/lib/crm/sourcing-candidates"
import { prisma } from "@/lib/prisma"
import type { PageQuery } from "@/server/queries/persons"

// La purge n'a lieu qu'à l'écriture : une lecture ignore les candidats échus, qu'ils aient été supprimés ou non.
const liveAt = (now: Date): Prisma.SourcingCandidateWhereInput => ({
  createdAt: { gte: candidateRetentionCutoff(now) },
})

// Lecture sans `use cache`, comme les autres lectures admin : elle relit la base juste après ses propres mutations.
export function findSourcingCandidateById(id: string, now: Date) {
  return prisma.sourcingCandidate.findFirst({ where: { id, ...liveAt(now) } })
}

// Société et titre suffisent à la recherche des outils.
export function findSourcingCandidateSearchRows(now: Date) {
  return prisma.sourcingCandidate.findMany({
    where: liveAt(now),
    select: { id: true, companyName: true, title: true, status: true },
  })
}

export async function findSourcingCandidatesPage(
  page: PageQuery<
    Prisma.SourcingCandidateWhereInput,
    Prisma.SourcingCandidateOrderByWithRelationInput
  >,
  now: Date,
) {
  const where: Prisma.SourcingCandidateWhereInput = { AND: [page.where, liveAt(now)] }
  const [rows, total] = await prisma.$transaction([
    prisma.sourcingCandidate.findMany({ ...page, where }),
    prisma.sourcingCandidate.count({ where }),
  ])
  return { rows, total }
}
