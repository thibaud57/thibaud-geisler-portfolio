import "server-only"

import { isActiveRunStatus, toRunEvent, type RunEvent } from "@/lib/agent-os/run-events"
import { assembleReply, turnSettlementOf } from "@/lib/assistant/conversations"
import { logger } from "@/lib/logger"
import { AGENT_OS_TIMEOUT_MS, isNetworkFailure } from "@/server/agent-os/client"
import type { AgentOsResult } from "@/server/agent-os/errors"
import { openRunEvents } from "@/server/agent-os/events"
import { getRunIfKept } from "@/server/agent-os/read-run"
import { fail, ok } from "@/server/result"

import { settleTurn, type TurnSettlement } from "./conversations"

export type SettleOutcome = "settled" | "active" | "unchanged"

// Un run purgé par agent-os ne rend plus sa réponse : le tour reste sans texte.
const EXPIRED_SETTLEMENT: TurnSettlement = {
  reply: null,
  outcome: "EXPIRED",
  failureReason: null,
  quotaResetsAt: null,
}

// Le statut final est le dernier événement du flux : un flux fermé sans lui (redémarrage, proxy) est tronqué.
const endsWithFinalStatus = (events: readonly RunEvent[]): boolean => {
  const last = events.at(-1)
  return last?.type === "status" && !isActiveRunStatus(last.status)
}

// Le règlement s'écrit une seule fois : une relecture coupée ne doit rien rendre, sinon une réponse tronquée serait figée.
// `openRunEvents` termine son itération sans erreur à l'abandon du signal, d'où le contrôle explicite.
async function replayEvents(runId: string): Promise<AgentOsResult<readonly RunEvent[]>> {
  const signal = AbortSignal.timeout(AGENT_OS_TIMEOUT_MS)
  const opened = await openRunEvents(runId, { signal })
  if (!opened.ok) return opened

  try {
    const streamed = await Array.fromAsync(opened.value)
    const events = streamed.flatMap(({ event }) => toRunEvent(event) ?? [])
    if (signal.aborted || !endsWithFinalStatus(events)) return fail({ code: "unreachable" })
    return ok(events)
  } catch (err) {
    if (!isNetworkFailure(err)) throw err
    logger.warn({ err, event: "assistant:replay_interrupted", runId })
    return fail({ code: "unreachable" })
  }
}

async function settlementOf(runId: string): Promise<AgentOsResult<TurnSettlement | null>> {
  const read = await getRunIfKept(runId)
  if (!read.ok) return read
  if (read.value === null) return ok(EXPIRED_SETTLEMENT)

  const final = turnSettlementOf(read.value)
  if (final === null) return ok(null)

  const replay = await replayEvents(runId)
  if (!replay.ok) return replay
  return ok({ reply: assembleReply(replay.value), ...final })
}

export async function settleRunTurn(runId: string): Promise<AgentOsResult<SettleOutcome>> {
  const settlement = await settlementOf(runId)
  if (!settlement.ok) return settlement
  if (settlement.value === null) return ok("active")

  const written = await settleTurn(runId, settlement.value)
  if (!written) return ok("unchanged")

  logger.info({ event: "assistant:turn_settled", runId, outcome: settlement.value.outcome })
  return ok("settled")
}
