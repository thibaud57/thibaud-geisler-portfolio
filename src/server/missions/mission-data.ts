import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import type { OpportunityId } from "@/lib/ids"
import type { prisma } from "@/lib/prisma"

// Une opportunité qui porte des phases, des CRA ou des chantiers doit rester acceptée : les clés étrangères `Restrict` en sont le filet, cette lecture rend la raison avant l'écriture.
export async function hasMissionData(
  client: Prisma.TransactionClient | typeof prisma,
  opportunityId: OpportunityId,
): Promise<boolean> {
  const row = await client.opportunity.findFirst({
    where: {
      id: opportunityId,
      OR: [
        { phases: { some: {} } },
        { activityReports: { some: {} } },
        { workstreams: { some: {} } },
      ],
    },
    select: { id: true },
  })
  return row !== null
}
