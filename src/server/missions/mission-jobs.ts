import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import type { OpportunityId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"

export interface MissionJobFacts {
  opportunityId: OpportunityId
}

/** Les faits que lit un lancement de job de mission : `null` quand l'opportunité est absente ou n'est plus une mission. */
export async function findMissionJobFacts(
  opportunityId: OpportunityId,
  db: Prisma.TransactionClient = prisma,
): Promise<MissionJobFacts | null> {
  const opportunity = await db.opportunity.findFirst({
    where: { id: opportunityId, status: "ACCEPTEE" },
    select: { id: true },
  })
  return opportunity === null ? null : { opportunityId }
}
