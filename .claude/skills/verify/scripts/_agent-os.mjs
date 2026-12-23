// Faux agent-os des vérifications à l'écran : réponses au format de `src/server/agent-os/openapi.json`, données fictives.
// Une route nouvelle s'ajoute à `ROUTES`, jamais dans un second serveur.
//
// Lancer : `node .claude/skills/verify/scripts/_agent-os.mjs [port]` (port libre par défaut, annoncé sur la sortie).
// Panne et lenteur d'une route, à chaud (un identifiant de run s'écrit `{id}`). Les pannes envoyées remplacent les
// précédentes, `{}` rétablit toujours le cas nominal, un envoi qui ne fait que déplacer des runs les garde :
//   curl -X PUT http://localhost:<port>/_fake -d '{"GET /repos":{"status":503,"delayMs":12000}}'
// Les runs vivent en mémoire. Un run créé reste « queued » jusqu'à ce qu'un contrôle le déplace, par la même route :
//   curl -X PUT http://localhost:<port>/_fake -d '{"runs":{"<id>":{"status":"failed","failure_reason":"push_failed"}}}'
// Les événements d'un run s'envoient de même, au format du contrat (`at` facultatif), avant les déplacements du même envoi.
// Un changement de statut écrit son événement `status` de lui-même :
//   curl -X PUT http://localhost:<port>/_fake -d '{"events":{"<id>":[{"kind":"text","text":"Je lis.","starts_message":true}]}}'
// Une panne de statut sur `GET /runs/{id}/events` coupe aussi les flux ouverts.

import { randomUUID } from "node:crypto"
import { createServer } from "node:http"
import { text } from "node:stream/consumers"
import { setTimeout as sleep } from "node:timers/promises"
import { crc32, deflateSync } from "node:zlib"

const ACTIVE = new Set(["queued", "running", "waiting"])
const STOPPED = new Set(["failed", "interrupted"])
const EVENTS_ROUTE = "GET /runs/{id}/events"
const runs = new Map()
const runIdsByKey = new Map()
// Événements et flux ouverts, par run. Les identifiants SSE croissent d'un run à l'autre, comme en base
const eventLogs = new Map()
const openStreams = new Map()
let lastEventId = 0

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

const frameOf = ({ id, data }) => `event: ${data.kind}\nid: ${id}\ndata: ${JSON.stringify(data)}\n\n`

// Ce que l'état d'un run garde de ses événements
function reflect(run, { kind, at, ...event }) {
  if (kind === "todo") run.todo = event.tasks
  if (kind === "question") run.question = { questions: event.questions, asked_at: at }
  if (kind === "approval") run.approval = { ...event, asked_at: at }
}

function emit(run, event) {
  const record = { id: ++lastEventId, data: { at: new Date().toISOString(), ...event } }
  eventLogs.set(run.id, [...(eventLogs.get(run.id) ?? []), record])
  reflect(run, record.data)
  for (const stream of openStreams.get(run.id) ?? []) stream.write(frameOf(record))
}

const emitStatus = (run) => emit(run, { kind: "status", status: run.status, failure_reason: run.failure_reason })

function closeStreams(runId) {
  for (const stream of openStreams.get(runId) ?? []) stream.end()
  openStreams.delete(runId)
}

// `updated_at` avance strictement à chaque changement d'état : l'app ignore une lecture qui n'est pas plus récente.
// Le flux d'un run se ferme après son état final
function move(run, changes) {
  const updated_at = new Date(Math.max(Date.now(), Date.parse(run.updated_at) + 1)).toISOString()
  const { status } = run
  Object.assign(run, { failure_reason: null, quota_resets_at: null }, changes, { updated_at })
  if (run.status !== "waiting") Object.assign(run, { question: null, approval: null })
  if (run.status !== status) emitStatus(run)
  if (!ACTIVE.has(run.status)) closeStreams(run.id)
  return run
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
    quota_delta: null, summary: null, entities: [], produced_specs: null, todo: null, created_at: at, updated_at: at,
  }
  runs.set(run.id, run)
  runIdsByKey.set(idempotency_key, run.id)
  emitStatus(run)
  return new Reply(201, run)
}

// Un tour d'une conversation de l'assistant : son run, en file comme les autres
function openTurn(conversation_id, { message, attachments = [], idempotency_key }) {
  const request = { type: "assistant", conversation_id, message, attachments }
  const created = createRun({ body: { request, idempotency_key } })
  const run = created instanceof Reply ? created.body : created
  run.worker = "assistant"
  return new Reply(201, { conversation_id, run, new_session: false })
}

// Rend la réponse elle-même : le flux reste ouvert tant que le run est actif
const streamEvents = (run, { headers }) => (response) => {
  const after = Number(headers["last-event-id"] ?? 0)
  response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" })
  response.flushHeaders()
  for (const record of eventLogs.get(run.id) ?? []) if (record.id > after) response.write(frameOf(record))
  if (!ACTIVE.has(run.status)) return response.end()

  const streams = openStreams.get(run.id) ?? new Set()
  openStreams.set(run.id, streams.add(response))
  response.on("close", () => streams.delete(response))
}

// Réponse ou décision : le run doit attendre, et attendre celle-là
function resume(run, event) {
  emit(run, event)
  return move(run, { status: "running" })
}

// PNG fabriqué en mémoire : une maquette d'écran en aplats, quelques Ko
function pngOf(width, height, colorAt) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const frame = Buffer.alloc(8)
    frame.writeUInt32BE(data.length, 0)
    frame.writeUInt32BE(crc32(body), 4)
    return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2], 8) // 8 bits par canal, couleurs vraies
  // Chaque ligne commence par son octet de filtre, nul
  const lines = Array.from({ length: height }, (_, y) =>
    Buffer.from([0, ...Array.from({ length: width }, (_, x) => colorAt(x, y)).flat()]),
  )
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(lines))),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

const BLOCKS = [
  { x: 24, y: 24, w: 432, h: 40, color: [255, 255, 255] },
  { x: 24, y: 88, w: 320, h: 14, color: [161, 161, 170] },
  { x: 24, y: 114, w: 400, h: 14, color: [212, 212, 216] },
  { x: 24, y: 140, w: 280, h: 14, color: [212, 212, 216] },
  ...[24, 176, 328].map((x) => ({ x, y: 184, w: 128, h: 80, color: [143, 168, 142] })),
]
const SCREENSHOT = pngOf(480, 300, (x, y) =>
  BLOCKS.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)?.color ?? [244, 244, 245],
)

// Les images qu'un run a montrées, et elles seules
function attachmentOf(run, { attachmentId }) {
  const shown = (eventLogs.get(run.id) ?? []).some(({ data }) => data.attachment_id === attachmentId)
  if (!shown) return refusal(404, "attachment_not_found")
  return (response) => {
    response.writeHead(200, { "Content-Type": "image/png", "Content-Length": SCREENSHOT.length })
    response.end(SCREENSHOT)
  }
}

// Les routes d'un run existant
const onRun = (handler) => (input) =>
  runs.has(input.id) ? handler(runs.get(input.id), input) : refusal(404, "run_not_found")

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
  [EVENTS_ROUTE]: onRun(streamEvents),
  "GET /runs/{id}/attachments/{attachment_id}": onRun(attachmentOf),
  "POST /runs/{id}/answer": onRun((run, { body }) => {
    if (run.status !== "waiting") return refusal(409, "not_waiting")
    if (!run.question) return refusal(409, "not_a_question")
    // Une réponse à une question d'avant ne ferme pas celle qui attend
    const asked = run.question.questions.map(({ question }) => question)
    if (Object.keys(body.answers).some((question) => !asked.includes(question))) return refusal(409, "not_waiting")
    return resume(run, { kind: "answer", answers: body.answers })
  }),
  "POST /runs/{id}/decision": onRun((run, { body: { approval_id, decision } }) => {
    if (run.status !== "waiting") return refusal(409, "not_waiting")
    if (!run.approval) return refusal(409, "not_an_approval")
    if (run.approval.approval_id !== approval_id) return refusal(409, "stale_approval")
    return resume(run, { kind: "decision", approval_id, decision })
  }),
  "POST /conversations": ({ body }) => openTurn(randomUUID(), body),
  "POST /conversations/{id}/messages": ({ id, body }) => openTurn(id, body),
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
const ERROR_CODES = { 401: "unauthorized", 404: "not_found", 409: "not_waiting", 502: "bad_gateway", 503: "github_unavailable" }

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
  const id = /^\/(?:runs|conversations)\/([^/]+)/.exec(pathname)?.[1]
  const attachmentId = /\/attachments\/([^/]+)$/.exec(pathname)?.[1]
  const template = id ? pathname.replace(id, "{id}") : pathname
  const route = `${request.method} ${attachmentId ? template.replace(attachmentId, "{attachment_id}") : template}`

  if (route === "PUT /_fake") {
    const body = parseFaults(await text(request))
    if (body === null) return reply(response, 400, { error: "objet JSON attendu" })
    const { runs: moves = {}, events = {}, ...nextFaults } = body
    const unknown = [...Object.keys(moves), ...Object.keys(events)].find((runId) => !runs.has(runId))
    if (unknown) return reply(response, 404, { error: `run inconnu : ${unknown}` })
    for (const [runId, sent] of Object.entries(events)) for (const event of sent) emit(runs.get(runId), event)
    for (const [runId, changes] of Object.entries(moves)) move(runs.get(runId), changes)
    if (!("runs" in body || "events" in body) || Object.keys(nextFaults).length > 0) faults = nextFaults
    if (nextFaults[EVENTS_ROUTE]?.status) for (const runId of [...openStreams.keys()]) closeStreams(runId)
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
  const input = { id, attachmentId, headers: request.headers, query: searchParams, body: sent ? JSON.parse(sent) : null }
  const result = handler(input)
  if (typeof result === "function") return result(response)
  return result instanceof Reply ? reply(response, result.status, result.body) : reply(response, 200, result)
})

// Boucle locale seule : rien à exposer au réseau
server.listen(Number(process.argv[2] ?? 0), "127.0.0.1", () => console.log(`faux agent-os sur http://localhost:${server.address().port}`))
