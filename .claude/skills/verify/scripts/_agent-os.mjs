// Faux agent-os des vérifications à l'écran : réponses au format de `src/server/agent-os/openapi.json`, données fictives.
// Une route nouvelle s'ajoute à `ROUTES`, jamais dans un second serveur.
//
// Lancer : `node .claude/skills/verify/scripts/_agent-os.mjs [port]` (port libre par défaut, annoncé sur la sortie).
// Panne et lenteur d'une route, à chaud (un identifiant de run s'écrit `{id}`). Les pannes envoyées remplacent les
// précédentes, `{}` rétablit toujours le cas nominal, un envoi qui ne fait que déplacer des runs les garde :
//   curl -X PUT http://localhost:<port>/_fake -d '{"GET /repos":{"status":503,"delayMs":12000}}'
// Une route de dépôt se vise aussi pour lui seul, par son chemin, qui l'emporte sur `{owner}/{name}` :
//   curl -X PUT http://localhost:<port>/_fake -d '{"GET /repos/acme/veille-musicale/specs":{"delayMs":8000}}'
// Les runs vivent en mémoire. Un run créé reste « queued » jusqu'à ce qu'un contrôle le déplace, par la même route :
//   curl -X PUT http://localhost:<port>/_fake -d '{"runs":{"<id>":{"status":"failed","failure_reason":"push_failed"}}}'
// Les événements d'un run s'envoient de même, au format du contrat (`at` facultatif), avant les déplacements du même envoi.
// Un changement de statut écrit son événement `status` de lui-même :
//   curl -X PUT http://localhost:<port>/_fake -d '{"events":{"<id>":[{"kind":"text","text":"Je lis.","starts_message":true}]}}'
// Les constats d'un run d'audit se posent par la même route, en remplaçant les précédents : aucun sans envoi. L'app ne
// les lit qu'une fois le run « done », et une panne de `GET /runs/{id}/findings` les rend illisibles :
//   curl -X PUT http://localhost:<port>/_fake -d '{"findings":{"<id>":[{"severity":"high","category":"quality","title":"Flux lu sans délai","detail":"Un flux muet bloque la collecte.","path":"src/feed.ts","line":42}]}}'
// Un run d'audit qui porte une adresse `site` audite le site : ses constats visent une page et ses catégories s'ajoutent
// à celles du dépôt (`seo`, `performance`, `accessibility`) :
//   curl -X PUT http://localhost:<port>/_fake -d '{"findings":{"<id>":[{"severity":"medium","category":"accessibility","title":"Image sans texte","detail":"Une image ne se décrit pas.","page":"/fr/services"}]}}'
// Une panne de statut sur `GET /runs/{id}/events` coupe aussi les flux ouverts.
// Une panne peut porter son code d'erreur : '{"POST /runs/{id}/answer":{"status":409,"code":"attachment_unavailable"}}'.
// Une pièce déposée par `POST /attachments` se relit sur tout run dont une réponse ou un message la cite ; un événement
// écrit à la main peut citer une pièce jamais déposée, servie alors par une image ou un PDF d'exemple selon son type.
// Un déplacement pose aussi tout autre champ du run : la pull request et les specs produites d'une session à sa fin.
//   curl -X PUT http://localhost:<port>/_fake -d '{"runs":{"<id>":{"status":"done","pr_url":"https://github.com/acme/agent-veille/pull/191","produced_specs":[{"feature_slug":"alertes","subproject":"01","slug":"schema","title":"Schéma des alertes","goal":"Garder chaque alerte.","depends_on":[],"spec_path":"docs/superpowers/specs/alertes/01-schema-design.md","plan_path":"docs/superpowers/plans/alertes/01-schema.md"}]}}}'
// Un message refusé se provoque par la panne de sa route :
//   curl -X PUT http://localhost:<port>/_fake -d '{"POST /runs/{id}/messages":{"status":409,"code":"not_retouchable"}}'
// Une retouche s'abandonne une fois échouée ou arrêtée, depuis l'app ou, comme de Telegram, par son `abandoned_at` :
//   curl -X PUT http://localhost:<port>/_fake -d '{"runs":{"<id>":{"status":"failed","abandoned_at":"2027-01-05T09:00:00Z"}}}'
// Les sessions de specs (`document`, `specs`, `quick_spec`) sont des runs comme les autres, une seule active par cible.
// Leurs sources sont des pièces déposées. Seuls les dépôts de `FEATURES` ont une BRAINSTORM, préfixe d'un passage ignoré
// (`acme/verify-<hex>-agent-veille` lit celle d'`acme/agent-veille`) : les autres répondent 404.
// Les specs d'un dépôt sont dans `SPECS`, liste vide pour les autres. Le dépôt archivé répond 409 aux deux lectures.
// Un merge se simule en changeant les specs d'un dépôt, désigné en entier : chaque ligne envoyée, au format de `SPECS`,
// remplace celle de même feature et de même numéro ou s'ajoute. Un nouvel envoi remplace le précédent :
//   curl -X PUT http://localhost:<port>/_fake -d '{"specs":{"acme/agent-veille":[["alertes","02","envoi-des-alertes","Envoi des alertes","implemented",true]]}}'

import { randomUUID } from "node:crypto"
import { createServer } from "node:http"
import { buffer, text } from "node:stream/consumers"
import { setTimeout as sleep } from "node:timers/promises"
import { crc32, deflateSync } from "node:zlib"

const ACTIVE = new Set(["queued", "running", "waiting"])
const STOPPED = new Set(["failed", "interrupted"])
const EVENTS_ROUTE = "GET /runs/{id}/events"
const runs = new Map()
const runIdsByKey = new Map()
// Ce qu'une clé de suite a envoyé : la rejouer avec autre chose est un conflit
const followUpsByKey = new Map()
const uploads = new Map()
const findingsByRun = new Map()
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
// Ce qu'une session de specs écrit, à la place de la branche que nomme un run de carte
const SESSION_BRANCHES = {
  document: ({ document, feature }) => `docs/${document}-${feature}`,
  specs: ({ feature }) => `docs/specs-${feature}`,
  quick_spec: ({ slug }) => `docs/quick-spec-${slug}`,
}
const cardBranch = ({ type, slug, feature_slug }) => (type === "correction" ? `fix/${slug}` : `feat/${feature_slug}`)
const branchOf = (request) => `${request.repo} ${(SESSION_BRANCHES[request.type] ?? cardBranch)(request)}`

// Un run actif par carte et par branche, comme agent-os : un audit lit une copie détachée, sans branche
function busy(request, cardId) {
  const active = [...runs.values()].filter((run) => ACTIVE.has(run.status))
  if (cardId && active.some((run) => run.card_id === cardId)) return refusal(409, "card_busy")
  // Un job n'a ni dépôt ni branche
  const branched = request.repo && request.type !== "audit"
  const taken = branched && active.some((run) => branchOf(run.request) === branchOf(request))
  return taken ? refusal(409, "branch_busy") : null
}

const frameOf = ({ id, data }) => `event: ${data.kind}\nid: ${id}\ndata: ${JSON.stringify(data)}\n\n`

// Ce que l'état d'un run garde de ses événements
function reflect(run, { kind, at, ...event }) {
  if (kind === "todo") run.todo = event.tasks
  if (kind === "question") run.question = { questions: event.questions, asked_at: at }
  if (kind === "approval") run.approval = { ...event, asked_at: at }
}

// Champs que le contrat émet toujours, qu'un événement écrit à la main peut taire
const EVENT_DEFAULTS = {
  tool: { target: null, label: null, agent_id: null },
  answer: { attachments: [] },
  message: { attachments: [] },
}

function emit(run, event) {
  const data = { at: new Date().toISOString(), ...EVENT_DEFAULTS[event.kind], ...event }
  const record = { id: ++lastEventId, data }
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

// Un run neuf, en file : ses événements d'ouverture précèdent le `queued`
function queueRun(fields, ...opening) {
  const at = new Date().toISOString()
  const run = {
    id: randomUUID(), status: "queued", failure_reason: null, pr_url: null, worker: "dev", card_id: null,
    parent_run_id: null, question: null, approval: null, abandoned_at: null, quota_resets_at: null, model: null,
    cost: "0", quota_delta: null, summary: null, entities: [], produced_specs: null, todo: null, created_at: at,
    updated_at: at, ...fields,
  }
  runs.set(run.id, run)
  for (const event of opening) emit(run, event)
  emitStatus(run)
  return run
}

function createRun({ body: { request, card_id = null, idempotency_key } }) {
  const replayed = runs.get(runIdsByKey.get(idempotency_key))
  if (replayed) return replayed
  const refused = busy(request, card_id)
  if (refused) return refused
  if (request.type in SESSION_BRANCHES && !refsOf(request.sources ?? [])) return refusal(409, "attachment_unavailable")

  // agent-os rend l'adresse d'un audit, nulle pour celui du dépôt
  const stored = request.type === "audit" ? { site: null, ...request } : request
  const run = queueRun({ request: stored, card_id })
  runIdsByKey.set(idempotency_key, run.id)
  return new Reply(201, run)
}

// Constats d'un audit, complétés des champs que le contrat émet toujours
const findingsOf = (sent) =>
  sent.map((finding) => ({
    id: randomUUID(), path: null, line: null, page: null, created_at: new Date().toISOString(), ...finding,
  }))

// Les références des pièces citées, `null` si l'une est inconnue : agent-os ne dit pas laquelle
const refsOf = (ids) => (ids.every((id) => uploads.has(id)) ? ids.map((id) => uploads.get(id).ref) : null)

// Suite d'un run terminé : une retouche, nouveau run de la chaîne, ou la relance d'un run de dev arrêté
function sendMessage(run, { body: { message, idempotency_key, attachments = [] } }) {
  const followUp = JSON.stringify([run.id, message, [...attachments].sort()])
  const known = runs.get(runIdsByKey.get(idempotency_key))
  if (known) return followUpsByKey.get(idempotency_key) === followUp ? known : refusal(409, "idempotency_conflict")

  const relaunches = STOPPED.has(run.status) && run.request.repo && !run.abandoned_at
  const retouches =
    run.status === "done" &&
    !["audit", "assistant"].includes(run.request.type) &&
    // Une retouche abandonnée rend la main au run qu'elle suivait
    ![...runs.values()].some((other) => other.parent_run_id === run.id && !other.abandoned_at)
  if (!relaunches && !retouches) return refusal(409, "not_retouchable")

  const refs = refsOf(attachments)
  if (!refs) return refusal(409, "attachment_unavailable")
  const refused = busy(run.request, run.card_id)
  if (refused) return refused

  const opening = { kind: "message", text: message, attachments: refs }
  if (relaunches) {
    emit(run, opening)
    return move(run, { status: "queued" })
  }
  const { worker, card_id, request } = run
  const retouch = queueRun({ worker, card_id, request, parent_run_id: run.id }, opening)
  runIdsByKey.set(idempotency_key, retouch.id)
  followUpsByKey.set(idempotency_key, followUp)
  return new Reply(201, retouch)
}

// La BRAINSTORM d'un dépôt, MVP puis Post-MVP : section, numéro, titre et slug
const FEATURES = {
  "acme/agent-veille": [
    ["mvp", 1, "Collecte des sources", "collecte-des-sources"],
    ["mvp", 2, "Résumé du matin", "resume-du-matin"],
    ["post_mvp", 3, "Alertes", "alertes"],
  ],
  "acme/veille-musicale": [
    ["mvp", 1, "Alertes", "alertes"],
    ["mvp", 2, "Catalogue des sorties", "catalogue-des-sorties"],
  ],
  // BRAINSTORM hors format : aucune feature lue
  "acme/notes-libres": [],
}

// Les specs d'un dépôt : feature, numéro, slug, titre, statut et présence du plan
const SPECS = {
  "acme/agent-veille": [
    ["alertes", "01", "schema-des-alertes", "Schéma des alertes", "implemented", true],
    ["alertes", "02", "envoi-des-alertes", "Envoi des alertes", "approved", true],
    ["alertes", "03", "relance-des-envois", "Relance des envois", "archived", true],
    ["ancien-essai", "01", "prototype", "Prototype abandonné", "archived", false],
    ["collecte-des-sources", "01", "lecture-des-flux", "Lecture des flux", "implemented", true],
    ["collecte-des-sources", "02", "dedoublonnage", "Dédoublonnage des articles", "implemented", true],
    ["correctifs-divers", "01", "journal-des-erreurs", "Journal des erreurs", "approved", false],
  ],
  "acme/veille-musicale": [
    ["alertes", "01", "suivi-des-artistes", "Suivi des artistes", "approved", true],
    ["alertes", "02", "notification-des-sorties", "Notification des sorties", "approved", false],
  ],
  "acme/assistant-facturation": [["releve-mensuel", "01", "export", "Export du relevé", "implemented", true]],
  "acme/notes-libres": [["collecte", "01", "import", "Import des notes", "approved", false]],
}

const ARCHIVED_REPO = "acme/site-vitrine"
// Lignes posées par `PUT /_fake`, par nom de dépôt entier
const specChanges = new Map()
const unprefixed = (repo) => repo.replace(/\/verify-[0-9a-f]{6}-/, "/")

function featuresOf({ repo }) {
  const name = unprefixed(repo)
  if (name === ARCHIVED_REPO) return refusal(409, "repo_not_piloted")
  const listed = FEATURES[name]
  if (!listed) return refusal(404, "brainstorm_not_found")
  return listed.map(([section, number, title, slug]) => ({ section, number, title, slug }))
}

function specsOf({ repo }) {
  const name = unprefixed(repo)
  if (name === ARCHIVED_REPO) return refusal(409, "repo_not_piloted")
  const keyOf = ([feature, subproject]) => `${feature}/${subproject}`
  const rows = new Map([...(SPECS[name] ?? []), ...(specChanges.get(repo) ?? [])].map((row) => [keyOf(row), row]))
  // Triées par feature puis numéro, comme agent-os
  return [...rows.keys()].sort().map((key) => {
    const [feature_slug, subproject, slug, title, status, planned] = rows.get(key)
    return {
      feature_slug,
      subproject,
      slug,
      title,
      status,
      spec_path: `docs/superpowers/specs/${feature_slug}/${subproject}-${slug}-design.md`,
      plan_path: planned ? `docs/superpowers/plans/${feature_slug}/${subproject}-${slug}.md` : null,
    }
  })
}

// Les types que `POST /attachments` accepte, par extension : genre du contrat et type MIME
const UPLOADABLE = {
  pdf: ["pdf", "application/pdf"],
  png: ["png", "image/png"],
  jpg: ["jpeg", "image/jpeg"],
  jpeg: ["jpeg", "image/jpeg"],
  gif: ["gif", "image/gif"],
  webp: ["webp", "image/webp"],
  md: ["markdown", "text/markdown"],
  txt: ["text", "text/plain"],
  csv: ["csv", "text/csv"],
}

function upload({ headers, body }) {
  const encoded = /filename\*=UTF-8''([^;\s]+)/i.exec(headers["content-disposition"] ?? "")?.[1]
  const name = encoded ? decodeURIComponent(encoded) : ""
  const type = UPLOADABLE[name.split(".").pop().toLowerCase()]
  if (!type) return refusal(415, "attachment_type_refused")

  const [kind, media_type] = type
  const id = randomUUID()
  uploads.set(id, { ref: { id, name, media_type, size_bytes: body.length }, bytes: body })
  return new Reply(201, { id, kind, size_bytes: body.length })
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

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n")

const sendBytes = (type, bytes) => (response) => {
  response.writeHead(200, { "Content-Type": type, "Content-Length": bytes.length })
  response.end(bytes)
}

// Les images qu'un run a montrées et les pièces que ses réponses et messages citent, elles seules
function attachmentOf(run, { attachmentId }) {
  const events = (eventLogs.get(run.id) ?? []).map(({ data }) => data)
  if (events.some(({ attachment_id }) => attachment_id === attachmentId)) return sendBytes("image/png", SCREENSHOT)

  const cited = events.flatMap(({ attachments = [] }) => attachments).find(({ id }) => id === attachmentId)
  if (!cited) return refusal(404, "attachment_not_found")
  const uploaded = uploads.get(attachmentId)
  if (uploaded) return sendBytes(uploaded.ref.media_type, uploaded.bytes)
  return cited.media_type.startsWith("image/") ? sendBytes("image/png", SCREENSHOT) : sendBytes("application/pdf", PDF)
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
  "GET /repos/{owner}/{name}/features": featuresOf,
  "GET /repos/{owner}/{name}/specs": specsOf,
  "POST /runs": createRun,
  "POST /attachments": upload,
  "GET /runs": ({ query }) => ({
    items: [...runs.values()].reverse().slice(0, Number(query.get("limit") ?? 50)),
    next_before: null,
  }),
  "GET /runs/{id}": onRun((run) => run),
  [EVENTS_ROUTE]: onRun(streamEvents),
  "GET /runs/{id}/findings": onRun((run) => findingsByRun.get(run.id) ?? []),
  "GET /runs/{id}/attachments/{attachment_id}": onRun(attachmentOf),
  "POST /runs/{id}/answer": onRun((run, { body }) => {
    const { answers, attachments = [] } = body
    // Des pièces n'accompagnent qu'une réponse tapée
    if (attachments.length > 0 && !Object.values(answers).some(({ kind }) => kind === "text")) {
      const detail = { type: "value_error", loc: ["body", "attachments"], msg: "pièces sans réponse text" }
      return new Reply(422, { detail: [detail] })
    }
    if (run.status !== "waiting") return refusal(409, "not_waiting")
    if (!run.question) return refusal(409, "not_a_question")
    // Une réponse à une question d'avant ne ferme pas celle qui attend
    const asked = run.question.questions.map(({ question }) => question)
    if (Object.keys(answers).some((question) => !asked.includes(question))) return refusal(409, "not_waiting")
    const refs = refsOf(attachments)
    if (!refs) return refusal(409, "attachment_unavailable")
    return resume(run, { kind: "answer", answers, attachments: refs })
  }),
  "POST /runs/{id}/messages": onRun(sendMessage),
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

const failure = (response, status, code = ERROR_CODES[status] ?? "internal_error") =>
  reply(response, status, errorOut(code))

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
  const repo = /^\/repos\/([^/]+\/[^/]+)\/(?:features|specs)$/.exec(pathname)?.[1]
  const named = repo ? pathname.replace(repo, "{owner}/{name}") : pathname
  const template = id ? named.replace(id, "{id}") : named
  const route = `${request.method} ${attachmentId ? template.replace(attachmentId, "{attachment_id}") : template}`

  if (route === "PUT /_fake") {
    const body = parseFaults(await text(request))
    if (body === null) return reply(response, 400, { error: "objet JSON attendu" })
    const { runs: moves = {}, events = {}, findings = {}, specs = {}, ...nextFaults } = body
    const unknown = [moves, events, findings].flatMap(Object.keys).find((runId) => !runs.has(runId))
    if (unknown) return reply(response, 404, { error: `run inconnu : ${unknown}` })
    // Avant les déplacements : un run qui passe « done » a déjà ses constats
    for (const [runId, sent] of Object.entries(findings)) findingsByRun.set(runId, findingsOf(sent))
    for (const [runId, sent] of Object.entries(events)) for (const event of sent) emit(runs.get(runId), event)
    for (const [runId, changes] of Object.entries(moves)) move(runs.get(runId), changes)
    for (const [name, rows] of Object.entries(specs)) specChanges.set(name, rows)
    const scripted = ["runs", "events", "findings", "specs"].some((key) => key in body)
    if (!scripted || Object.keys(nextFaults).length > 0) faults = nextFaults
    if (nextFaults[EVENTS_ROUTE]?.status) for (const runId of [...openStreams.keys()]) closeStreams(runId)
    return reply(response, 200, faults)
  }

  const { status, code, delayMs = 0 } = faults[`${request.method} ${pathname}`] ?? faults[route] ?? {}
  console.log(`${route}${status ? ` -> ${status}` : ""}${delayMs ? ` après ${delayMs} ms` : ""}`)
  // Lu avant l'attente : l'app coupe une réponse trop lente, un corps lu ensuite arrêterait le faux
  const sent = await buffer(request)
  await sleep(delayMs)
  // Tout jeton passe : seule son absence est refusée, le faux ne connaît pas celui de l'app
  if (!request.headers.authorization?.startsWith("Bearer ")) return failure(response, 401)
  if (status) return failure(response, status, code)
  const handler = ROUTES[route]
  if (!handler) return failure(response, 404)
  // Une pièce déposée arrive en octets bruts, tout autre corps en JSON
  const raw = request.headers["content-type"] === "application/octet-stream"
  const body = raw ? sent : sent.length > 0 ? JSON.parse(sent.toString("utf8")) : null
  const input = { id, attachmentId, repo, headers: request.headers, query: searchParams, body }
  const result = handler(input)
  if (typeof result === "function") return result(response)
  return result instanceof Reply ? reply(response, result.status, result.body) : reply(response, 200, result)
})

// Boucle locale seule : rien à exposer au réseau
server.listen(Number(process.argv[2] ?? 0), "127.0.0.1", () => console.log(`faux agent-os sur http://localhost:${server.address().port}`))
