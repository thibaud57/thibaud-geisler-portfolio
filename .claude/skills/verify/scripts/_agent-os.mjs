// Faux agent-os des vérifications à l'écran : réponses au format de `src/server/agent-os/openapi.json`, données fictives.
// Une route nouvelle s'ajoute à `ROUTES`, jamais dans un second serveur.
//
// Lancer : `node .claude/skills/verify/scripts/_agent-os.mjs [port]` (port libre par défaut, annoncé sur la sortie).
// Panne et lenteur d'une route, à chaud (un identifiant de run s'écrit `{id}`). Les pannes envoyées remplacent les
// précédentes, `{}` rétablit toujours le cas nominal, un envoi qui ne fait que déplacer des runs les garde :
//   curl -X PUT http://localhost:<port>/_fake -d '{"GET /repos":{"status":503,"delayMs":12000}}'
// Les runs vivent en mémoire. Un run créé reste « queued » jusqu'à ce qu'un contrôle le déplace, par la même route :
//   curl -X PUT http://localhost:<port>/_fake -d '{"runs":{"<id>":{"status":"failed","failure_reason":"push_failed"}}}'

import { randomUUID } from "node:crypto"
import { createServer } from "node:http"
import { text } from "node:stream/consumers"
import { setTimeout as sleep } from "node:timers/promises"

const ACTIVE = new Set(["queued", "running", "waiting"])
const STOPPED = new Set(["failed", "interrupted"])
const runs = new Map()
const runIdsByKey = new Map()

// Réponse d'un autre statut que 200
class Reply {
  constructor(status, body) {
    this.status = status
    this.body = body
  }
}

const errorOut = (code) => ({ code, request_id: null })
const refusal = (status, code) => new Reply(status, errorOut(code))
const branchOf = ({ type, repo, slug, feature_slug }) => `${repo} ${type === "correction" ? `fix/${slug}` : `feat/${feature_slug}`}`

// Un run actif par carte et par branche, comme agent-os
function busy(request, cardId) {
  const active = [...runs.values()].filter((run) => ACTIVE.has(run.status))
  if (cardId && active.some((run) => run.card_id === cardId)) return refusal(409, "card_busy")
  // Un job n'a ni dépôt ni branche
  const taken = request.repo && active.some((run) => branchOf(run.request) === branchOf(request))
  return taken ? refusal(409, "branch_busy") : null
}

// `updated_at` avance strictement à chaque changement d'état : l'app ignore une lecture qui n'est pas plus récente
function move(run, changes) {
  const updated_at = new Date(Math.max(Date.now(), Date.parse(run.updated_at) + 1)).toISOString()
  return Object.assign(run, { failure_reason: null, quota_resets_at: null }, changes, { updated_at })
}

function createRun({ body: { request, card_id = null, idempotency_key } }) {
  const replayed = runs.get(runIdsByKey.get(idempotency_key))
  if (replayed) return replayed
  const refused = busy(request, card_id)
  if (refused) return refused

  const at = new Date().toISOString()
  const run = {
    id: randomUUID(), status: "queued", failure_reason: null, pr_url: null, worker: "dev", card_id, parent_run_id: null,
    request, question: null, approval: null, abandoned_at: null, quota_resets_at: null, model: null, cost: "0",
    quota_delta: null, summary: null, entities: [], produced_specs: null, created_at: at, updated_at: at,
  }
  runs.set(run.id, run)
  runIdsByKey.set(idempotency_key, run.id)
  return new Reply(201, run)
}

// Les routes d'un run existant
const onRun = (handler) => ({ id }) => (runs.has(id) ? handler(runs.get(id)) : refusal(404, "run_not_found"))

const ROUTES = {
  "GET /repos": () => [
    { full_name: "acme/agent-veille", archived: false },
    { full_name: "acme/assistant-facturation", archived: false },
    { full_name: "acme/site-vitrine", archived: true },
    { full_name: "acme/veille-musicale", archived: false },
  ],
  "POST /runs": createRun,
  "GET /runs": ({ query }) => ({
    items: [...runs.values()].reverse().slice(0, Number(query.get("limit") ?? 50)),
    next_before: null,
  }),
  "GET /runs/{id}": onRun((run) => run),
  "POST /runs/{id}/retry": onRun((run) => {
    if (!STOPPED.has(run.status) || run.abandoned_at) return refusal(409, "not_retryable")
    return busy(run.request, run.card_id) ?? move(run, { status: "queued" })
  }),
  // Comme agent-os, l'abandon n'avance pas `updated_at`
  "POST /runs/{id}/abandon": onRun((run) => {
    if (!STOPPED.has(run.status) || run.abandoned_at) return refusal(409, "not_abandonable")
    return Object.assign(run, { abandoned_at: new Date().toISOString() })
  }),
  "POST /runs/{id}/stop": onRun((run) => {
    if (!ACTIVE.has(run.status)) return { outcome: "already_finished", status: run.status }
    move(run, { status: "interrupted" })
    return { outcome: "interrupted", status: null }
  }),
}

// Code de `ErrorOut` rendu pour une panne forcée, par statut
const ERROR_CODES = { 401: "unauthorized", 404: "not_found", 502: "bad_gateway", 503: "github_unavailable" }

let faults = {}

function reply(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json" })
  response.end(JSON.stringify(body))
}

const failure = (response, status) =>
  reply(response, status, errorOut(ERROR_CODES[status] ?? "internal_error"))

// `null` : corps illisible, les pannes en cours restent
function parseFaults(body) {
  try {
    const parsed = JSON.parse(body || "{}")
    return typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
}

const server = createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://localhost")
  const id = /^\/runs\/([^/]+)/.exec(pathname)?.[1]
  const route = `${request.method} ${id ? pathname.replace(id, "{id}") : pathname}`

  if (route === "PUT /_fake") {
    const body = parseFaults(await text(request))
    if (body === null) return reply(response, 400, { error: "objet JSON attendu" })
    const { runs: moves = {}, ...nextFaults } = body
    const unknown = Object.keys(moves).find((runId) => !runs.has(runId))
    if (unknown) return reply(response, 404, { error: `run inconnu : ${unknown}` })
    for (const [runId, changes] of Object.entries(moves)) move(runs.get(runId), changes)
    if (!("runs" in body) || Object.keys(nextFaults).length > 0) faults = nextFaults
    return reply(response, 200, faults)
  }

  const { status, delayMs = 0 } = faults[route] ?? {}
  console.log(`${route}${status ? ` -> ${status}` : ""}${delayMs ? ` après ${delayMs} ms` : ""}`)
  // Lu avant l'attente : l'app coupe une réponse trop lente, un corps lu ensuite arrêterait le faux
  const sent = await text(request)
  await sleep(delayMs)
  // Tout jeton passe : seule son absence est refusée, le faux ne connaît pas celui de l'app
  if (!request.headers.authorization?.startsWith("Bearer ")) return failure(response, 401)
  if (status) return failure(response, status)
  const handler = ROUTES[route]
  if (!handler) return failure(response, 404)
  const result = handler({ id, query: searchParams, body: sent ? JSON.parse(sent) : null })
  return result instanceof Reply ? reply(response, result.status, result.body) : reply(response, 200, result)
})

// Boucle locale seule : rien à exposer au réseau
server.listen(Number(process.argv[2] ?? 0), "127.0.0.1", () => console.log(`faux agent-os sur http://localhost:${server.address().port}`))
