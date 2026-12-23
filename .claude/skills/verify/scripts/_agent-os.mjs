// Faux agent-os des vérifications à l'écran : réponses au format de `src/server/agent-os/openapi.json`, données fictives.
// Une route nouvelle s'ajoute à `ROUTES`, jamais dans un second serveur.
//
// Lancer : `node .claude/skills/verify/scripts/_agent-os.mjs [port]` (port libre par défaut, annoncé sur la sortie).
// Panne et lenteur d'une route, à chaud, `{}` rétablissant le cas nominal :
//   curl -X PUT http://localhost:<port>/_fake -d '{"GET /repos":{"status":503,"delayMs":12000}}'

import { createServer } from "node:http"
import { text } from "node:stream/consumers"
import { setTimeout as sleep } from "node:timers/promises"

const ROUTES = {
  "GET /repos": () => [
    { full_name: "acme/agent-veille", archived: false },
    { full_name: "acme/assistant-facturation", archived: false },
    { full_name: "acme/site-vitrine", archived: true },
    { full_name: "acme/veille-musicale", archived: false },
  ],
}

// Code de `ErrorOut` rendu pour une panne forcée, par statut
const ERROR_CODES = { 401: "unauthorized", 404: "not_found", 502: "bad_gateway", 503: "github_unavailable" }

let faults = {}

function reply(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json" })
  response.end(JSON.stringify(body))
}

const failure = (response, status) =>
  reply(response, status, { code: ERROR_CODES[status] ?? "internal_error", request_id: null })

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
  const { pathname } = new URL(request.url, "http://localhost")
  const route = `${request.method} ${pathname}`

  if (route === "PUT /_fake") {
    const body = parseFaults(await text(request))
    if (body === null) return reply(response, 400, { error: "objet JSON attendu" })
    faults = body
    return reply(response, 200, faults)
  }

  const { status, delayMs = 0 } = faults[route] ?? {}
  console.log(`${route}${status ? ` -> ${status}` : ""}${delayMs ? ` après ${delayMs} ms` : ""}`)
  await sleep(delayMs)
  // Tout jeton passe : seule son absence est refusée, le faux ne connaît pas celui de l'app
  if (!request.headers.authorization?.startsWith("Bearer ")) return failure(response, 401)
  if (status) return failure(response, status)
  const handler = ROUTES[route]
  return handler ? reply(response, 200, handler()) : failure(response, 404)
})

// Boucle locale seule : rien à exposer au réseau
server.listen(Number(process.argv[2] ?? 0), "127.0.0.1", () => console.log(`faux agent-os sur http://localhost:${server.address().port}`))
