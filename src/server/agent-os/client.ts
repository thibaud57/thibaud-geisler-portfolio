import "server-only"

import { z } from "zod"

import { env } from "@/env"
import type {
  AnswerIn,
  AttachmentOut,
  DecisionIn,
  FeatureOut,
  MessageIn,
  RepoOut,
  RepoSpecOut,
  RunCreate,
  StopOut,
  TranscriptionOut,
} from "@/generated/agent-os/types.gen"
import {
  zAttachmentOut,
  zConversationRunOut,
  zFindingOut,
  zHealthDownOut,
  zHealthOut,
  zReadFeaturesReposOwnerNameFeaturesGetResponse,
  zReadRepoSpecsReposOwnerNameSpecsGetResponse,
  zReadReposReposGetResponse,
  zReadRunFindingsRunsRunIdFindingsGetResponse,
  zRunOut,
  zRunPage,
  zStopOut,
  zTranscriptionOut,
} from "@/generated/agent-os/zod.gen"
import { contentDispositionOf } from "@/lib/content-disposition"
import type { DevCardId } from "@/lib/ids"
import { TRANSCRIPTION_CONTENT_TYPE } from "@/lib/assistant/transcription"
import { logger } from "@/lib/logger"
import { parseJsonOrUndefined } from "@/lib/json"
import { fail, ok } from "@/server/result"

import { readErrorResponse, unexpected, type AgentOsResult } from "./errors"

export const AGENT_OS_TIMEOUT_MS = 10_000
// Le corps est relayé au rythme où le navigateur l'envoie : 32 Mio sur une connexion lente dépassent de loin 10 s
const ATTACHMENT_UPLOAD_TIMEOUT_MS = 5 * 60_000
// agent-os attend jusqu'à 75 s la réponse du modèle : la marge couvre l'envoi des 2 Mio
const TRANSCRIPTION_TIMEOUT_MS = 90_000

// Signatures réseau d'undici : `fetch failed` (connexion, DNS ou redirection refusée, porte une `cause`) et `terminated`
// (corps coupé). Tout autre `TypeError` est une erreur de programmation et remonte.
const UNDICI_NETWORK_MESSAGES: ReadonlySet<string> = new Set(["fetch failed", "terminated"])

export const isNetworkFailure = (err: unknown): err is TypeError | DOMException =>
  (err instanceof TypeError && UNDICI_NETWORK_MESSAGES.has(err.message)) ||
  (err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError"))

// Seul le nom de l'erreur et le chemin sans query sont loggués : ni URL, ni en-têtes, ni jeton, ni corps.
const reportNetworkFailure = (path: string, err: unknown): null => {
  if (!isNetworkFailure(err)) throw err
  logger.warn({ event: "agent_os:unreachable", cause: err.name, path: path.split("?")[0] })
  return null
}

/**
 * Appel authentifié d'agent-os. `null` : échec réseau ou délai dépassé (loggué en `warn`), toute autre erreur est relancée.
 * L'URL est fixée par l'env, pas fournie par un utilisateur : `safeFetch` (SSRF) refuserait justement
 * cette adresse interne. `redirect: "error"` empêche une redirection d'emporter le jeton ailleurs.
 */
export async function agentOsFetch(path: string, init: RequestInit): Promise<Response | null> {
  const headers = new Headers(init.headers)
  headers.set("Authorization", `Bearer ${env.AGENT_OS_SERVICE_TOKEN}`)
  if (init.body !== undefined && init.body !== null && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }
  const url = new URL(`${env.AGENT_OS_URL.replace(/\/$/, "")}${path}`)

  try {
    return await fetch(url, {
      ...init,
      headers,
      redirect: "error",
      cache: "no-store",
      signal: init.signal ?? AbortSignal.timeout(AGENT_OS_TIMEOUT_MS),
    })
  } catch (err) {
    return reportNetworkFailure(path, err)
  }
}

type Accepted<T> = Readonly<Partial<Record<number, z.ZodType<T>>>>

/**
 * `failure_reason` reste une string : agent-os élargit ses raisons par PR, l'énumération générée ferait refuser
 * un run (ou un statut du flux) `failed` porteur d'une raison nouvelle.
 */
export const zOpenFailureReason = z.string().nullable()

const zAgentOsRun = zRunOut.extend({ failure_reason: zOpenFailureReason })
const zAgentOsRunPage = zRunPage.extend({ items: z.array(zAgentOsRun) })
const zAgentOsConversationRun = zConversationRunOut.extend({ run: zAgentOsRun })

export type AgentOsRun = z.infer<typeof zAgentOsRun>
export type AgentOsRunPage = z.infer<typeof zAgentOsRunPage>
export type AgentOsConversationRun = z.infer<typeof zAgentOsConversationRun>
export type AgentOsFinding = z.infer<typeof zFindingOut>

/** `null` : coupure pendant la lecture du corps, le service n'a pas fini de répondre. */
const readBody = async (
  path: string,
  response: Response,
): Promise<{ readonly json: unknown } | null> => {
  try {
    return { json: parseJsonOrUndefined(await response.text()) }
  } catch (err) {
    return reportNetworkFailure(path, err)
  }
}

const readResponse = async <T>(
  path: string,
  response: Response | null,
  accepted: Accepted<T>,
): Promise<AgentOsResult<T>> => {
  if (response === null) return fail({ code: "unreachable" })

  const read = await readBody(path, response)
  if (read === null) return fail({ code: "unreachable" })

  const schema = accepted[response.status]
  if (schema === undefined) return fail(readErrorResponse(response.status, read.json))

  const parsed = schema.safeParse(read.json)
  return parsed.success ? ok(parsed.data) : fail(unexpected(response.status))
}

const call = async <T>(
  method: "GET" | "POST",
  path: string,
  accepted: Accepted<T>,
  body?: unknown,
  signal?: AbortSignal,
): Promise<AgentOsResult<T>> => {
  const response = await agentOsFetch(path, {
    method,
    signal,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return readResponse(path, response, accepted)
}

const runPath = (runId: string, action?: string) =>
  `/runs/${encodeURIComponent(runId)}${action === undefined ? "" : `/${action}`}`

const RUN: Accepted<AgentOsRun> = { 200: zAgentOsRun }
const RUN_OR_CREATED: Accepted<AgentOsRun> = { 200: zAgentOsRun, 201: zAgentOsRun }
const RUN_PAGE: Accepted<AgentOsRunPage> = { 200: zAgentOsRunPage }
const STOP: Accepted<StopOut> = { 200: zStopOut }
const CONVERSATION_RUN: Accepted<AgentOsConversationRun> = {
  200: zAgentOsConversationRun,
  201: zAgentOsConversationRun,
}
const REPLAYABLE_RUN: Accepted<{ run: AgentOsRun; created: boolean }> = {
  200: zAgentOsRun.transform((run) => ({ run, created: false })),
  201: zAgentOsRun.transform((run) => ({ run, created: true })),
}
const FINDINGS: Accepted<AgentOsFinding[]> = { 200: zReadRunFindingsRunsRunIdFindingsGetResponse }
const REPOS: Accepted<RepoOut[]> = { 200: zReadReposReposGetResponse }
const FEATURES: Accepted<FeatureOut[]> = { 200: zReadFeaturesReposOwnerNameFeaturesGetResponse }
const REPO_SPECS: Accepted<RepoSpecOut[]> = {
  200: zReadRepoSpecsReposOwnerNameSpecsGetResponse,
}
const ATTACHMENT: Accepted<AttachmentOut> = { 201: zAttachmentOut }
const TRANSCRIPTION: Accepted<TranscriptionOut> = { 200: zTranscriptionOut }
const HEALTH: Accepted<{ up: boolean; stopped: readonly string[] }> = {
  200: zHealthOut.transform(() => ({ up: true, stopped: [] })),
  503: zHealthDownOut.transform(({ stopped }) => ({ up: false, stopped })),
}

export const createRun = (
  request: RunCreate["request"],
  idempotencyKey: string,
  cardId?: DevCardId,
) =>
  call("POST", "/runs", REPLAYABLE_RUN, {
    request,
    idempotency_key: idempotencyKey,
    card_id: cardId,
  })

export const getRun = (runId: string, signal?: AbortSignal) =>
  call("GET", runPath(runId), RUN, undefined, signal)

export function listRuns(
  page: { limit?: number; before?: string },
  signal?: AbortSignal,
): Promise<AgentOsResult<AgentOsRunPage>> {
  const query = new URLSearchParams()
  if (page.limit !== undefined) query.set("limit", String(page.limit))
  if (page.before !== undefined) query.set("before", page.before)
  const suffix = query.size === 0 ? "" : `?${query.toString()}`
  return call("GET", `/runs${suffix}`, RUN_PAGE, undefined, signal)
}

export const listFindings = (runId: string, signal?: AbortSignal) =>
  call("GET", runPath(runId, "findings"), FINDINGS, undefined, signal)

export const stopRun = (runId: string) => call("POST", runPath(runId, "stop"), STOP)

export const answerRun = (
  runId: string,
  answers: AnswerIn["answers"],
  attachments: string[] = [],
) => call("POST", runPath(runId, "answer"), RUN, { answers, attachments })

export const decideRun = (runId: string, approvalId: string, decision: DecisionIn["decision"]) =>
  call("POST", runPath(runId, "decision"), RUN, { approval_id: approvalId, decision })

export const retryRun = (runId: string) => call("POST", runPath(runId, "retry"), RUN)

export const abandonRun = (runId: string) => call("POST", runPath(runId, "abandon"), RUN)

export const sendRunMessage = (
  runId: string,
  message: string,
  idempotencyKey: string,
  attachments: string[] = [],
) =>
  call("POST", runPath(runId, "messages"), RUN_OR_CREATED, {
    message,
    idempotency_key: idempotencyKey,
    attachments,
  })

export const startConversation = (input: MessageIn) =>
  call("POST", "/conversations", CONVERSATION_RUN, input)

export const sendConversationMessage = (conversationId: string, input: MessageIn) =>
  call(
    "POST",
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
    CONVERSATION_RUN,
    input,
  )

export const getHealth = () => call("GET", "/health", HEALTH)

export const listRepos = () => call("GET", "/repos", REPOS)

const repoPath = (repo: string) => `/repos/${repo.split("/").map(encodeURIComponent).join("/")}`

/** Les features de la BRAINSTORM du dépôt `owner/name`, MVP puis Post-MVP. */
export const listFeatures = (repo: string) => call("GET", `${repoPath(repo)}/features`, FEATURES)

/** Les specs de sub-project du dépôt `owner/name`, sur `develop`, triées par feature puis numéro. */
export const listRepoSpecs = (repo: string) => call("GET", `${repoPath(repo)}/specs`, REPO_SPECS)

type StreamedResponse = Response & { readonly body: ReadableStream<Uint8Array> }

const hasBody = (response: Response): response is StreamedResponse => response.body !== null

/**
 * Ouvre un `GET` dont le corps se lit en flux, un statut non 200 étant rendu avant tout flux. Le `signal` de l'appelant
 * couvre tout le flux et remplace le délai d'`agentOsFetch` (un flux d'événements vit bien plus longtemps) : seule
 * l'attente des en-têtes reste bornée, sinon un service qui accepte la connexion sans répondre bloquerait jusqu'au
 * départ du navigateur.
 */
export async function openAgentOsStream(
  path: string,
  options: {
    readonly headers?: HeadersInit
    readonly signal: AbortSignal
    readonly headerTimeoutMs: number
  },
): Promise<AgentOsResult<StreamedResponse>> {
  const headerTimeout = new AbortController()
  const timer = setTimeout(() => {
    headerTimeout.abort()
  }, options.headerTimeoutMs)
  const response = await agentOsFetch(path, {
    method: "GET",
    headers: options.headers,
    signal: AbortSignal.any([options.signal, headerTimeout.signal]),
  })
    .catch((err: unknown) => {
      // L'appelant est parti : `fetch` rejette avec sa raison à lui, qui n'est pas une panne à relancer
      if (options.signal.aborted) return null
      throw err
    })
    .finally(() => {
      clearTimeout(timer)
    })
  if (response === null) return fail({ code: "unreachable" })
  if (response.status !== 200) {
    const body = await readBody(path, response)
    return fail(
      body === null ? { code: "unreachable" } : readErrorResponse(response.status, body.json),
    )
  }
  return hasBody(response) ? ok(response) : fail(unexpected(response.status))
}

export const openRunAttachment = (
  runId: string,
  attachmentId: string,
  signal: AbortSignal,
): Promise<AgentOsResult<Response>> =>
  openAgentOsStream(runPath(runId, `attachments/${encodeURIComponent(attachmentId)}`), {
    signal,
    headerTimeoutMs: AGENT_OS_TIMEOUT_MS,
  })

// Corps brut relayé en flux, sans passer en mémoire ; agent-os le borne et le type lui-même.
async function relayBody<T>(
  path: string,
  body: ReadableStream<Uint8Array>,
  headers: Record<string, string>,
  timeoutMs: number,
  accepted: Accepted<T>,
): Promise<AgentOsResult<T>> {
  // `duplex` est exigé par le fetch de Node pour un corps en flux, mais absent du `RequestInit` de la lib DOM
  const init: RequestInit & { readonly duplex: "half" } = {
    method: "POST",
    body,
    duplex: "half",
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  }
  return readResponse(path, await agentOsFetch(path, init), accepted)
}

export const uploadAttachment = (
  body: ReadableStream<Uint8Array>,
  file: { name: string; size: number },
): Promise<AgentOsResult<AttachmentOut>> =>
  relayBody(
    "/attachments",
    body,
    {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": contentDispositionOf(file.name),
      "Content-Length": String(file.size),
    },
    ATTACHMENT_UPLOAD_TIMEOUT_MS,
    ATTACHMENT,
  )

/** Ne jamais rejouer : une transcription expirée a pu être facturée. */
export const transcribeAudio = (
  body: ReadableStream<Uint8Array>,
  size: number,
): Promise<AgentOsResult<TranscriptionOut>> =>
  relayBody(
    "/transcriptions",
    body,
    { "Content-Type": TRANSCRIPTION_CONTENT_TYPE, "Content-Length": String(size) },
    TRANSCRIPTION_TIMEOUT_MS,
    TRANSCRIPTION,
  )
