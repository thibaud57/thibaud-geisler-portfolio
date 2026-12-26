import "server-only"

import { randomUUID } from "node:crypto"

import type { RunCreate } from "@/generated/agent-os/types.gen"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import type { DevCardId } from "@/lib/ids"

import { createRun, type AgentOsRun } from "./client"

/**
 * Un envoi dont la réponse s'est perdue garde sa clé chez l'appelant. agent-os ne rejoue que la demande identique :
 * changée sous cette clé, elle est refusée (`idempotency_conflict`). Un run rejoué déjà fini n'est pas le lancement
 * demandé, sauf pour une carte : il la fait avancer ou se solde sur elle, seul un run abandonné n'y est plus rien.
 * Dans ces cas elle repart sous une clé neuve.
 */
export async function createRunOrRenewKey(
  request: RunCreate["request"],
  idempotencyKey: string,
  cardId?: DevCardId,
) {
  const isSpent = (run: AgentOsRun) =>
    cardId === undefined ? !isActiveRunStatus(run.status) : run.abandoned_at !== null

  const created = await createRun(request, idempotencyKey, cardId)
  const spent = created.ok
    ? !created.value.created && isSpent(created.value.run)
    : created.error.code === "rejected" && created.error.reason === "idempotency_conflict"
  return spent ? createRun(request, randomUUID(), cardId) : created
}
