import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import {
  opportunityIdSchema,
  type ActivityReportId,
  type MissionPhaseId,
  type OpportunityId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { lockRow } from "@/server/record-version"

// Ordre unique des verrous du suivi de mission : Opportunité, puis la fiche écrite (phase, CRA), puis la personne
// (clé étrangère de la jointure des destinataires). Un écrivain qui le suit ne s'inter-bloque avec aucun autre.
// Un chantier précède ses livrables (`lockWorkstreamDeliverables`) ; une écriture sur un chantier ne prend pas
// le verrou de l'Opportunité, seule sa création le fait.

export type OpportunityRefusal = { code: "not_found" } | { code: "opportunity_not_accepted" }

// Création : l'opportunité est verrouillée en premier ordre, un changement de statut ou de phase en cours d'écriture est vu par les lectures qui suivent.
export async function lockAcceptedOpportunity(
  tx: Prisma.TransactionClient,
  opportunityId: OpportunityId,
): Promise<OpportunityRefusal | null> {
  await lockRow(tx, "Opportunity", opportunityId)
  const opportunity = await tx.opportunity.findUnique({
    where: { id: opportunityId },
    select: { status: true },
  })
  if (!opportunity) return { code: "not_found" }
  return opportunity.status === "ACCEPTEE" ? null : { code: "opportunity_not_accepted" }
}

const OWNER_READS = {
  ActivityReport: (id: ActivityReportId) =>
    prisma.activityReport.findUnique({ where: { id }, select: { opportunityId: true } }),
  MissionPhase: (id: MissionPhaseId) =>
    prisma.missionPhase.findUnique({ where: { id }, select: { opportunityId: true } }),
}

type OwnedTable = keyof typeof OWNER_READS
type OwnedId<T extends OwnedTable> = Parameters<(typeof OWNER_READS)[T]>[0]

// L'opportunité d'une fiche ne change jamais : lue hors verrou, elle sert à verrouiller dans l'ordre commun.
export async function readOwnerOpportunityId<T extends OwnedTable>(
  table: T,
  id: OwnedId<T>,
): Promise<OpportunityId | null> {
  // TypeScript ne corrèle pas `table` et `id` à travers l'index de l'union : l'appelant, lui, est contraint.
  const owner = await (
    OWNER_READS[table] as (id: OwnedId<T>) => Promise<{ opportunityId: string } | null>
  )(id)
  return owner === null ? null : opportunityIdSchema.parse(owner.opportunityId)
}

// Modification : à poser en premier ordre de la transaction, `opportunityId` venant de `readOwnerOpportunityId`.
export async function lockOwnedRow<T extends OwnedTable>(
  tx: Prisma.TransactionClient,
  opportunityId: OpportunityId,
  table: T,
  id: OwnedId<T>,
): Promise<void> {
  await lockRow(tx, "Opportunity", opportunityId)
  await lockRow(tx, table, id)
}
