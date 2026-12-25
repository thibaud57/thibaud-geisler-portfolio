import "server-only"

import type { Prisma } from "@/generated/prisma/client"

import { AGENT_OS_TIMEOUT_MS } from "./client"

// La transaction tient le verrou pendant la lecture du dernier run puis la création du run, deux appels qui
// peuvent chacun durer `AGENT_OS_TIMEOUT_MS`. Un lancement concurrent attend la fin du premier avant de
// commencer les siens : le délai couvre les deux séquences, sinon il expirerait en attendant le verrou.
export const LAUNCH_TRANSACTION_TIMEOUT_MS = 4 * AGENT_OS_TIMEOUT_MS + 5_000

/**
 * Sérialise les lancements d'une même cible jusqu'à la fin de la transaction : « dernier run actif ? »
 * puis « créer le run » ne forment une décision atomique que sous ce verrou (deux onglets, liste et détail).
 * `scope` nomme la cible : `company:<id>`, `person:<id>`, `mission:<id>`, `audit:<id>` d'un projet de dev,
 * `spec:<id>` d'une carte ou `page:<job>`.
 * Premier ordre de la transaction : le verrou pris, les lectures suivantes voient le run de l'autre lancement.
 */
export async function lockLaunches(db: Prisma.TransactionClient, scope: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`launch:${scope}`}))`
}
