import { connection } from "next/server"
import * as z from "zod"

import { isActiveRunStatus, toRunEvent, type RunEvent } from "@/lib/agent-os/run-events"
import { getCurrentUser } from "@/lib/get-current-user"
import { logger } from "@/lib/logger"
import { getRun, isNetworkFailure } from "@/server/agent-os/client"
import { openRunEvents, type RunStreamEvent } from "@/server/agent-os/events"

const log = logger.child({ route: "/admin/api/runs/[id]/events" })

const runIdSchema = z.uuid()
// Les identifiants SSE d'agent-os sont des entiers jusqu'à 2^63 (19 chiffres)
const lastEventIdSchema = z.string().regex(/^\d{1,19}$/)
// Sous le délai d'inactivité des proxys : le lecteur d'agent-os écarte ses propres commentaires
const PING_INTERVAL_MS = 15_000

const encoder = new TextEncoder()
const PING = encoder.encode(": ping\n\n")

const sseFrame = (event: RunEvent, id?: string): Uint8Array => {
  const idLine = id === undefined ? "" : `id: ${id}\n`
  return encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n${idLine}\n`)
}

// `null` : coupure réseau en plein flux. L'itérateur lève alors le `TypeError` d'undici (l'abandon, lui, ne lève pas) ;
// seule la lecture amont est gardée, un bug de traduction ou d'écriture doit remonter.
async function readNext(
  iterator: AsyncIterator<RunStreamEvent>,
): Promise<IteratorResult<RunStreamEvent> | null> {
  try {
    return await iterator.next()
  } catch (err) {
    if (!isNetworkFailure(err)) throw err
    log.warn({ event: "agent_os:relay_interrupted", cause: err.name })
    return null
  }
}

/**
 * Relaie les événements puis, si le run n'est plus actif, écrit `end`. Sans `end` (run actif, relecture impossible),
 * le navigateur reprend par `Last-Event-ID` (redémarrage d'agent-os, retry qui rouvre un run).
 * `getRun` lit une raison d'échec inconnue de la copie du contrat : un run `failed` d'une raison nouvelle reçoit son `end`.
 */
async function relayEvents(
  runId: string,
  events: AsyncIterable<RunStreamEvent>,
  signal: AbortSignal,
  write: (chunk: Uint8Array) => void,
): Promise<void> {
  const iterator = events[Symbol.asyncIterator]()
  for (;;) {
    const next = await readNext(iterator)
    if (next === null) return
    if (next.done) break

    const runEvent = toRunEvent(next.value.event)
    if (runEvent !== null) write(sseFrame(runEvent, next.value.id))
  }
  if (signal.aborted) return

  const run = await getRun(runId)
  if (run.ok && !isActiveRunStatus(run.value.status)) write(sseFrame({ type: "end" }))
}

function relayStream(
  runId: string,
  events: AsyncIterable<RunStreamEvent>,
  signal: AbortSignal,
  upstream: AbortController,
): ReadableStream<Uint8Array> {
  // Un `enqueue` ou `close` après `cancel()` lève : l'état ouvert garde les deux
  let open = true
  let ping: ReturnType<typeof setInterval> | undefined
  // Chaque sortie coupe aussi l'appel amont : `cancel()` et une erreur n'ont pas de `request.signal` qui le fasse
  const stop = () => {
    open = false
    clearInterval(ping)
    upstream.abort()
  }

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (chunk: Uint8Array) => {
        if (open) controller.enqueue(chunk)
      }
      ping = setInterval(() => {
        write(PING)
      }, PING_INTERVAL_MS)

      const finish = (end: () => void) => {
        if (!open) return
        stop()
        end()
      }

      // Non attendu : `start()` ne doit pas retenir la réponse tant que le flux vit
      void relayEvents(runId, events, signal, write).then(
        () => {
          finish(() => {
            controller.close()
          })
        },
        (err: unknown) => {
          log.error({ err, event: "agent_os:relay_failed" })
          finish(() => {
            controller.error(err)
          })
        },
      )
    },
    cancel: stop,
  })
}

export async function GET(
  request: Request,
  context: RouteContext<"/admin/api/runs/[id]/events">,
): Promise<Response> {
  await getCurrentUser()
  await connection()

  const parsedId = runIdSchema.safeParse((await context.params).id)
  if (!parsedId.success) return new Response(null, { status: 404 })

  const lastEventId = lastEventIdSchema.safeParse(request.headers.get("Last-Event-ID")).data

  const upstream = new AbortController()
  const signal = AbortSignal.any([request.signal, upstream.signal])
  const opened = await openRunEvents(parsedId.data, { lastEventId, signal })
  if (!opened.ok) {
    // Le navigateur est parti pendant l'ouverture : l'échec vient de son abandon, pas d'agent-os, donc ni erreur ni Sentry
    if (request.signal.aborted) return new Response(null, { status: 499 })

    const { error } = opened
    if (error.code === "rejected" && error.status === 404)
      return new Response(null, { status: 404 })

    // Jamais le corps d'agent-os ni le jeton : le code et le statut suffisent à diagnostiquer
    log.error({
      event: "agent_os:relay_unavailable",
      code: error.code,
      ...("status" in error ? { status: error.status } : {}),
    })
    return new Response(null, { status: 502 })
  }

  return new Response(relayStream(parsedId.data, opened.value, signal, upstream), {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  })
}
