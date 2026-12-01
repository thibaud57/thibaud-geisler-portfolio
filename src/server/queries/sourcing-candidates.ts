import "server-only"

import type { CandidateStatus, Prisma } from "@/generated/prisma/client"
import { runRetentionCutoff } from "@/lib/agent-jobs/jobs"
import type { SourcingViewCandidate } from "@/lib/agent-jobs/sourcing-view"
import { candidateFreshness, candidateRetentionCutoff } from "@/lib/crm/sourcing-candidates"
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

// Entreprise et titre suffisent à la recherche des outils.
export function findSourcingCandidateSearchRows(now: Date) {
  return prisma.sourcingCandidate.findMany({
    where: liveAt(now),
    select: { id: true, companyName: true, title: true, status: true },
  })
}

// La requête de la vue exclut les écartés : en trouver un ici est un défaut de filtre, pas un cas à absorber.
const viewStatusOf = (status: CandidateStatus): SourcingViewCandidate["status"] => {
  if (status === "ECARTE") throw new Error("Un candidat écarté n'appartient pas à la vue Sourcing")
  return status
}

// Une ligne de la vue Sourcing : à trier, ou gardée avec un run encore lisible chez agent-os (son ajout, en cours ou à reprendre).
export async function findSourcingViewCandidates(
  now: Date,
): Promise<readonly SourcingViewCandidate[]> {
  const rows = await prisma.sourcingCandidate.findMany({
    where: {
      AND: [
        liveAt(now),
        {
          OR: [
            { status: "A_TRIER" },
            {
              status: "GARDE",
              jobRuns: { some: { createdAt: { gte: runRetentionCutoff(now) } } },
            },
          ],
        },
      ],
    },
  })

  return rows.map((row) => ({
    id: row.id,
    status: viewStatusOf(row.status),
    companyName: row.companyName,
    title: row.title,
    family: row.family,
    relevance: row.relevance,
    freshness: candidateFreshness(row, now),
    zone: row.zone,
    contactName: row.contactName,
    contactJobTitle: row.contactJobTitle,
    matchReason: row.matchReason,
    sourceUrl: row.sourceUrl,
    createdAt: row.createdAt,
  }))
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
