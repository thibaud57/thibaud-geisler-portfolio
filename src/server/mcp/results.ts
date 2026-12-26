import "server-only"
import type { CallToolResult } from "@modelcontextprotocol/server"
import { revalidateTag } from "next/cache"

import { zonedIsoInstant } from "@/lib/date-time"
import type { McpDomain } from "@/lib/mcp-domains"
import { assertNever } from "@/lib/assert-never"
import type { DomainResult, NotFound, Refusable } from "@/server/result"
import type { CascadeItem, WriteContext } from "@/server/mcp/entity-definition"
import type { McpLogger } from "@/server/mcp/logger"

// `this[key]` garde la `Date`, que `toJSON` a déjà changée en chaîne UTC.
function parisInstant(this: Record<string, unknown>, key: string, value: unknown): unknown {
  const raw = this[key]
  return raw instanceof Date ? zonedIsoInstant(raw) : value
}

export function toolJson(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, parisInstant) }] }
}

// Route handler : seul `revalidateTag(tag, "max")` y est permis (`updateTag` est réservé aux Server Actions).
export const revalidateTagMax = (tag: string): void => {
  revalidateTag(tag, "max")
}

export function toolError(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true }
}

export const notFoundMessage = (prefix: McpDomain, noun: string): string =>
  `No ${noun} has this id. Call ${prefix}_search or ${prefix}_query to find the right id, then call the tool again.`

export interface WriteTexts {
  events: { success: string; failure: string }
  failureMessage: string
}

// Un create n'a pas d'id à relire : `createCheck` dit comment vérifier l'existence avant de réessayer.
export function writeTexts(
  {
    prefix,
    key,
    noun,
    pronoun = "its",
  }: { prefix: McpDomain; key: string; noun: string; pronoun?: "its" | "their" },
  createCheck: string,
): { create: WriteTexts; update: WriteTexts; delete: WriteTexts } {
  const unsaved = `The ${noun} could not be saved because of an internal error.`
  return {
    create: {
      events: { success: `${key}:created`, failure: `${key}:create_failed` },
      failureMessage: `${unsaved} ${createCheck}`,
    },
    update: {
      events: { success: `${key}:updated`, failure: `${key}:update_failed` },
      failureMessage: `${unsaved} Call ${prefix}_fetch to check ${pronoun} current state before retrying.`,
    },
    delete: {
      events: { success: `${key}:deleted`, failure: `${key}:delete_failed` },
      failureMessage: `The ${noun} could not be deleted because of an internal error. Call ${prefix}_fetch to check whether it still exists before retrying.`,
    },
  }
}

interface ToolFailure {
  event: string
  message: string
  context?: object
}

// Seule `run` est gardée : un échec de `handle` (cache) ne doit pas passer pour un échec de l'opération.
export async function guardTool<T>(
  log: McpLogger,
  failure: ToolFailure,
  run: () => Promise<T>,
  handle: (value: T) => CallToolResult,
): Promise<CallToolResult> {
  let value: T
  try {
    value = await run()
  } catch (err) {
    log.error({ err, event: failure.event, ...failure.context })
    return toolError(failure.message)
  }
  return handle(value)
}

interface WriteRecordOptions<V, E extends { code: string }> {
  run: () => Promise<DomainResult<V, E>>
  ctx: { log: McpLogger }
  texts: WriteTexts
  logContext: object
  errorMessage: (error: E) => string
  invalidate: () => void
  logged: (value: V) => object
  rendered: (value: V) => unknown
}

export const byId = {
  logged: ({ id }: { id: string }) => ({ id }),
  rendered: (value: unknown) => value,
}

// L'échec attendu devient un message qui nomme la correction ; le succès invalide les listes de l'admin que l'entité alimente.
export function writeRecord<V, E extends { code: string }>({
  run,
  ctx,
  texts: { events, failureMessage },
  logContext,
  errorMessage,
  invalidate,
  logged,
  rendered,
}: WriteRecordOptions<V, E>): Promise<CallToolResult> {
  return guardTool(
    ctx.log,
    { event: events.failure, message: failureMessage, context: logContext },
    run,
    (result) => {
      if (!result.ok) return toolError(errorMessage(result.error))

      invalidate()
      ctx.log.info({ event: events.success, ...logged(result.value) })
      return toolJson(rendered(result.value))
    },
  )
}

// `refusal` : refus propre aux agents, que l'admin n'a pas.
interface DeletableRecord {
  readonly label: string
  readonly refusal: string | null
}

interface DeleteRecordOptions<R extends DeletableRecord, V, E extends { code: string }> {
  prefix: McpDomain
  entity: string
  id: string
  label: string
  current: () => Promise<R | null>
  // La fiche lue revient à `run` et `cascade` : ce qu'elle porte ne se relit pas.
  run: (record: R) => Promise<DomainResult<V, E>>
  ctx: WriteContext
  texts: WriteTexts
  invalidate: () => void
  cascade?: (value: V, record: R) => readonly CascadeItem[]
}

type DeleteOutcome<R, V, E extends { code: string }> =
  { refused: string } | { record: R; result: DomainResult<V, E> }

// `not_found` se rend ici : `errorMessage` ne reçoit que les autres codes et n'est exigé que s'il en reste.
// Sa surcharge vient d'abord : essayée après l'autre, elle perd le type de son paramètre dès que `run` lit la fiche.
export function deleteRecord<R extends DeletableRecord, V, E extends { code: string }>(
  options: DeleteRecordOptions<R, V, E> & { errorMessage: (error: Refusable<E>) => string },
): Promise<CallToolResult>
export function deleteRecord<R extends DeletableRecord, V, E extends NotFound>(
  options: DeleteRecordOptions<R, V, E>,
): Promise<CallToolResult>
// Le libellé se compare à la fiche avant tout appel de `run` : l'agent a lu ce qu'il supprime.
export function deleteRecord<R extends DeletableRecord, V, E extends { code: string }>({
  prefix,
  entity,
  id,
  label,
  current,
  run,
  ctx,
  texts: { events, failureMessage },
  // Sans `errorMessage`, les surcharges garantissent que `not_found` est le seul code : `assertNever` n'y est jamais atteint.
  errorMessage = (error: Refusable<E>): string => assertNever(error as never),
  invalidate,
  cascade = () => [],
}: DeleteRecordOptions<R, V, E> & {
  errorMessage?: (error: Refusable<E>) => string
}): Promise<CallToolResult> {
  const attempt = async (): Promise<DeleteOutcome<R, V, E>> => {
    const record = await current()
    if (record === null) return { refused: notFoundMessage(prefix, entity) }
    // Le libellé de l'appel est rogné par le schéma : celui de la fiche l'est aussi, casse et accents restent exacts.
    if (record.label.trim() !== label) {
      return {
        refused: `The ${entity} ${id} is named "${record.label}", not "${label}". Check the id with ${prefix}_search or ${prefix}_query, then call ${prefix}_delete again with its exact name.`,
      }
    }
    if (record.refusal !== null) return { refused: record.refusal }
    return { record, result: await run(record) }
  }

  return guardTool(
    ctx.log,
    { event: events.failure, message: failureMessage, context: { id } },
    attempt,
    (outcome) => {
      if ("refused" in outcome) return toolError(outcome.refused)
      if (!outcome.result.ok) {
        const { error } = outcome.result
        if (error.code === "not_found") return toolError(notFoundMessage(prefix, entity))
        return toolError(errorMessage(error as Refusable<E>))
      }

      invalidate()
      ctx.log.info({ event: events.success, id })
      return toolJson({
        deleted: { entity, id, label },
        cascade: cascade(outcome.result.value, outcome.record),
      })
    },
  )
}
