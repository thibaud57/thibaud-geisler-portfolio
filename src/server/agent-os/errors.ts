import "server-only"

import type { Logger } from "pino"
import { z } from "zod"

import type { ErrorCode } from "@/generated/agent-os/types.gen"
import { zErrorCode } from "@/generated/agent-os/zod.gen"
import type { DomainResult } from "@/server/result"

export type AgentOsError =
  | {
      readonly code: "rejected"
      readonly status: number
      readonly reason: ErrorCode | "unknown"
      readonly requestId: string | null
    }
  | { readonly code: "quota"; readonly window: string | null; readonly resetsAt: Date | null }
  | {
      readonly code: "invalid_request"
      readonly issues: readonly Readonly<z.infer<typeof validationSchema>["detail"][number]>[]
    }
  | { readonly code: "unreachable" }
  | { readonly code: "unexpected_response"; readonly status: number }

export type AgentOsResult<T> = DomainResult<T, AgentOsError>

const nullable = <T extends z.ZodType>(schema: T) =>
  schema.nullish().transform((value) => value ?? null)

// `code` reste une string : agent-os élargit ses codes par PR, le schéma généré refuserait un code inconnu.
const rejectionSchema = z.object({
  code: z.string(),
  request_id: nullable(z.string()),
})

// Une date de reprise illisible n'enlève pas son caractère de quota à la réponse : `resetsAt` vaut alors `null`.
const quotaSchema = z.object({
  code: z.literal("quota_guard"),
  window: nullable(z.string()),
  resets_at: nullable(z.iso.datetime({ offset: true }).transform((value) => new Date(value))).catch(
    null,
  ),
})

const validationSchema = z.object({
  detail: z.array(
    z.object({
      loc: z.array(z.union([z.string(), z.int()])),
      msg: z.string(),
      type: z.string(),
    }),
  ),
})

/** Ce qu'un log garde d'un échec d'agent-os : ni son corps ni le jeton, le code et le statut suffisent à diagnostiquer. */
export const agentOsErrorLogFields = (error: AgentOsError) => ({
  code: error.code,
  ...("status" in error ? { status: error.status } : {}),
})

/**
 * Réponse d'une route de relais quand agent-os n'a pas ouvert le flux. Un navigateur parti pendant l'ouverture fait
 * échouer celle-ci par son propre abandon, pas par agent-os : ni erreur ni Sentry.
 */
export function relayFailureResponse(
  error: AgentOsError,
  browser: AbortSignal,
  log: Pick<Logger, "error">,
): Response {
  if (browser.aborted) return new Response(null, { status: 499 })
  if (error.code === "rejected" && error.status === 404) return new Response(null, { status: 404 })

  log.error({ event: "agent_os:relay_unavailable", ...agentOsErrorLogFields(error) })
  return new Response(null, { status: 502 })
}

export const unexpected = (status: number): AgentOsError => ({
  code: "unexpected_response",
  status,
})

/** `undefined` quand le texte n'est pas du JSON : `JSON.parse` ne rend jamais `undefined`, le cas est donc sans ambiguïté. */
export const parseJsonOrUndefined = (text: string): unknown => {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err
    return undefined
  }
}

const readRejection = (status: number, body: unknown): AgentOsError => {
  const parsed = rejectionSchema.safeParse(body)
  if (!parsed.success) return unexpected(status)

  const known = zErrorCode.safeParse(parsed.data.code)
  return {
    code: "rejected",
    status,
    reason: known.success ? known.data : "unknown",
    requestId: parsed.data.request_id,
  }
}

// agent-os purge ses runs au-delà de leur rétention (`RUN_RETENTION_DAYS`) : un run inconnu ne compte plus (ni pour un lancement, ni pour une chaîne, ni pour un état).
export const isRunNotFound = (error: AgentOsError): boolean =>
  error.code === "rejected" && error.status === 404 && error.reason === "run_not_found"

// Le run a avancé pendant que l'admin lisait son état : la même issue pour trois refus d'agent-os.
const CONFLICT_REASONS: ReadonlySet<string> = new Set([
  "not_waiting",
  "stale_approval",
  "state_changed",
])

export const isRunConflict = (error: AgentOsError): boolean =>
  error.code === "rejected" && CONFLICT_REASONS.has(error.reason)

export const readErrorResponse = (status: number, body: unknown): AgentOsError => {
  const quota = status === 429 ? quotaSchema.safeParse(body) : null
  if (quota?.success) {
    return { code: "quota", window: quota.data.window, resetsAt: quota.data.resets_at }
  }

  const validation = status === 422 ? validationSchema.safeParse(body) : null
  if (validation?.success) return { code: "invalid_request", issues: validation.data.detail }

  return readRejection(status, body)
}
