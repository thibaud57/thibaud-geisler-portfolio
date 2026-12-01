import "server-only"

import { EventSourceParserStream, type EventSourceMessage } from "eventsource-parser/stream"
import { z } from "zod"

import {
  zAnswerEventOut,
  zApprovalEventOut,
  zDecisionEventOut,
  zEntityEventOut,
  zFindingEventOut,
  zQuestionEventOut,
  zStatusEventOut,
  zTextEventOut,
  zToolEventOut,
} from "@/generated/agent-os/zod.gen"
import { logger } from "@/lib/logger"
import { fail, ok } from "@/server/result"

import {
  AGENT_OS_TIMEOUT_MS,
  agentOsFetch,
  isNetworkFailure,
  readBody,
  zOpenFailureReason,
} from "./client"
import { parseJsonOrUndefined, readErrorResponse, unexpected, type AgentOsResult } from "./errors"

/**
 * Les genres d'événement du contrat. `image` (pièces jointes) en est absent : le portfolio ne le lit pas encore,
 * il est sauté comme tout genre inconnu. `failure_reason` suit la politique tolérante du client.
 */
export const agentOsEventSchema = z.discriminatedUnion("kind", [
  zStatusEventOut.extend({ failure_reason: zOpenFailureReason }),
  zTextEventOut,
  zQuestionEventOut,
  zApprovalEventOut,
  zAnswerEventOut,
  zDecisionEventOut,
  zFindingEventOut,
  zToolEventOut,
  zEntityEventOut,
])

export type AgentOsEvent = z.infer<typeof agentOsEventSchema>

export interface RunStreamEvent {
  /** Identifiant SSE d'agent-os (entier jusqu'à 2^63) : une string de bout en bout. */
  readonly id: string
  readonly event: AgentOsEvent
}

const KNOWN_KINDS: ReadonlySet<string> = new Set(
  agentOsEventSchema.options.map(({ shape }) => shape.kind.value),
)

type SkipReason = "missing_id" | "invalid_json" | "unknown_kind" | "invalid_event"

type ReadMessage =
  | { readonly outcome: "event"; readonly value: RunStreamEvent }
  | {
      readonly outcome: "skipped"
      readonly reason: SkipReason
      readonly eventId: string | undefined
      readonly kind: string | undefined
    }

const skip = (reason: SkipReason, eventId: string | undefined, kind?: string): ReadMessage => ({
  outcome: "skipped",
  reason,
  eventId,
  kind,
})

const kindOf = (json: unknown): string | undefined =>
  typeof json === "object" && json !== null && "kind" in json && typeof json.kind === "string"
    ? json.kind
    : undefined

// `kind` vient du `data` (discriminant de l'union), pas de la ligne SSE `event:`.
const readMessage = ({ id, data }: EventSourceMessage): ReadMessage => {
  if (id === undefined) return skip("missing_id", id)

  const json = parseJsonOrUndefined(data)
  if (json === undefined) return skip("invalid_json", id)

  const event = agentOsEventSchema.safeParse(json)
  if (event.success) return { outcome: "event", value: { id, event: event.data } }

  const kind = kindOf(json)
  return skip(
    kind !== undefined && !KNOWN_KINDS.has(kind) ? "unknown_kind" : "invalid_event",
    id,
    kind,
  )
}

// Jamais le `data` dans les logs : il porte du texte de message ou des arguments d'outil.
async function* readEvents(
  body: ReadableStream<BufferSource>,
  signal: AbortSignal,
): AsyncGenerator<RunStreamEvent> {
  const messages = body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())

  try {
    // Sortir de la boucle (fin, `break`, `return()`) annule le flux et ferme la connexion amont
    for await (const message of messages) {
      const read = readMessage(message)
      if (read.outcome === "event") {
        yield read.value
      } else {
        logger.warn({
          event: "agent_os:event_skipped",
          reason: read.reason,
          eventId: read.eventId,
          kind: read.kind,
        })
      }
    }
  } catch (err) {
    // L'abandon du client fait échouer la lecture du corps par sa raison (Next pose `ResponseAborted` quand le navigateur
    // part) ou par une coupure : c'est la fin attendue de l'itération
    if (!(signal.aborted && (err === signal.reason || isNetworkFailure(err)))) throw err
  }
}

/**
 * Ouvre le flux d'un run, repris après `lastEventId`. Le statut non 200 est rendu avant tout flux.
 * L'itérable se termine sans erreur à la fermeture du flux par agent-os ou à l'abandon du `signal` ;
 * une coupure réseau en plein flux le fait lever un `TypeError`, à traiter par l'appelant. Il doit être itéré, sinon la connexion reste ouverte jusqu'au `signal`.
 */
export async function openRunEvents(
  runId: string,
  options: { readonly lastEventId?: string; readonly signal: AbortSignal },
): Promise<AgentOsResult<AsyncIterable<RunStreamEvent>>> {
  const headers = new Headers({ Accept: "text/event-stream" })
  if (options.lastEventId !== undefined) headers.set("Last-Event-ID", options.lastEventId)

  const path = `/runs/${encodeURIComponent(runId)}/events`
  // Le signal du client remplace le délai de 10 s d'`agentOsFetch` (un flux vit bien plus longtemps) : seule l'attente
  // des en-têtes reste bornée, sinon un service qui accepte la connexion sans répondre bloquerait jusqu'au départ du navigateur
  const headerTimeout = new AbortController()
  const timer = setTimeout(() => {
    headerTimeout.abort()
  }, AGENT_OS_TIMEOUT_MS)
  const response = await agentOsFetch(path, {
    method: "GET",
    headers,
    signal: AbortSignal.any([options.signal, headerTimeout.signal]),
  }).finally(() => {
    clearTimeout(timer)
  })
  if (response === null) return fail({ code: "unreachable" })
  if (response.status !== 200) {
    const body = await readBody(path, response)
    return fail(
      body === null ? { code: "unreachable" } : readErrorResponse(response.status, body.json),
    )
  }
  if (response.body === null) return fail(unexpected(response.status))

  return ok(readEvents(response.body, options.signal))
}
