import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import type { CardWorker } from "@/lib/dev/card-runs"
import type { DevCardId } from "@/lib/ids"
import type { AgentOsError } from "@/server/agent-os/errors"
import { withLaunchLock } from "@/server/agent-os/launch-lock"
import { isAnyRunStillActive } from "@/server/agent-os/read-run"
import { fail, type DomainResult } from "@/server/result"

import { UNSETTLED_DEV_RUN } from "./run-state"

export type CardIdleError =
  { code: "card_busy"; by: CardWorker } | { code: "agent_os"; error: AgentOsError }

interface IdleCheck {
  /** Ce qui, au travail sur la carte, interdit de démarrer. */
  readonly blockers: readonly CardWorker[]
  /** Le run que l'appelant fait repartir : agent-os juge seul de lui, sa clé rejouée le retrouve actif. */
  readonly except?: string | undefined
}

function unsettledRunsOf(
  tx: Prisma.TransactionClient,
  cardId: DevCardId,
  worker: CardWorker,
  except: string | undefined,
): Promise<{ runId: string }[]> {
  const query = {
    where: { cardId, ...UNSETTLED_DEV_RUN, runId: { not: except } },
    select: { runId: true },
  }
  return worker === "run" ? tx.devCardRun.findMany(query) : tx.devSpecSession.findMany(query)
}

/**
 * Ce qui fait travailler sur une carte (lancement, relance, retouche) passe ici, run comme session : sous son verrou,
 * refusé tant qu'un de ses `blockers` tourne. Tous les non soldés se relisent, l'état enregistré pouvant dater.
 */
export function whileCardIdle<T, E extends { code: string }>(
  cardId: DevCardId,
  { blockers, except }: IdleCheck,
  start: (tx: Prisma.TransactionClient) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | CardIdleError>> {
  return withLaunchLock(
    `card:${cardId}`,
    async (tx): Promise<DomainResult<T, E | CardIdleError>> => {
      // La transaction n'a qu'une connexion : ses lectures se suivent, seuls les appels à agent-os partent ensemble.
      const unsettled = []
      for (const by of blockers) {
        unsettled.push({ by, runs: await unsettledRunsOf(tx, cardId, by, except) })
      }
      const checks = await Promise.all(
        unsettled.map(async ({ by, runs }) => ({ by, running: await isAnyRunStillActive(runs) })),
      )
      for (const { by, running } of checks) {
        if (!running.ok) return fail<CardIdleError>({ code: "agent_os", error: running.error })
        if (running.value) return fail<CardIdleError>({ code: "card_busy", by })
      }
      return start(tx)
    },
  )
}
