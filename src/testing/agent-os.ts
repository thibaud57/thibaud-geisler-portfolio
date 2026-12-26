import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from "node:http"
import { createServer as createTcpServer, type AddressInfo } from "node:net"

import { afterAll, beforeAll, beforeEach, vi } from "vitest"

import type { RunOut } from "@/generated/agent-os/types.gen"
import { parseJsonOrUndefined } from "@/lib/json"

export const FAKE_TOKEN = "fake-agent-os-token-0123456789ab"

// `data` est écrit tel quel quand c'est une chaîne (pour scripter un JSON cassé), sérialisé en JSON sinon.
export type FakeEvent =
  | { readonly id: string; readonly kind: string; readonly data: unknown }
  | { readonly comment: string }

export interface JsonResponse {
  readonly status: number
  readonly body: unknown
}

// Octets d'une pièce : `hang` les envoie sans clore la réponse, pour observer un relais en flux ou un abandon
export interface BytesResponse {
  readonly contentType: string
  readonly content: string
  readonly end: "close" | "hang"
}

// `drop` détruit le socket sans répondre : le client voit un échec réseau (service injoignable).
// `hang` accepte la requête et ne répond jamais : le client ne sort que par son délai ou son abandon.
export type FakeResponse =
  JsonResponse | BytesResponse | { readonly drop: true } | { readonly hang: true }

export interface RecordedRequest {
  readonly method: string
  readonly path: string
  readonly authorization: string | undefined
  readonly lastEventId: string | undefined
  readonly headers: IncomingHttpHeaders
  readonly body: unknown
}

export interface FakeAgentOs {
  readonly url: string
  /** File FIFO par méthode + chemin : la dernière réponse programmée est rejouée tant que rien n'est ajouté. */
  reply(method: "GET" | "POST", path: string, response: FakeResponse): void
  /** Rejoue les événements d'id > `Last-Event-ID` (les commentaires toujours), puis ferme ou maintient le flux. */
  script(runId: string, events: readonly FakeEvent[], end: "close" | "hang"): void
  readonly requests: readonly RecordedRequest[]
  /** Vide en place (le tableau `requests` gardé par les tests reste valide) : à appeler en `beforeEach` quand le faux est partagé. */
  reset(): void
  /** Connexions de flux encore ouvertes, pour observer qu'un client a coupé. */
  readonly openStreams: number
  close(): Promise<void>
}

interface StreamScript {
  readonly events: readonly FakeEvent[]
  readonly end: "close" | "hang"
}

const EVENTS_PATH = /^\/runs\/([^/]+)\/events$/

function frame(event: FakeEvent): string {
  if ("comment" in event) return `: ${event.comment}\n\n`
  const data = typeof event.data === "string" ? event.data : JSON.stringify(event.data)
  return `event: ${event.kind}\ndata: ${data}\nid: ${event.id}\n\n`
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks = await Array.fromAsync(req, (chunk: Uint8Array) => Buffer.from(chunk))
  const raw = Buffer.concat(chunks).toString("utf8")
  if (raw === "") return undefined
  const parsed = parseJsonOrUndefined(raw)
  return parsed === undefined ? raw : parsed
}

function sendJson(res: ServerResponse, { status, body }: JsonResponse): void {
  res.writeHead(status, { "content-type": "application/json" })
  res.end(body === undefined ? "" : JSON.stringify(body))
}

export async function startFakeAgentOs(): Promise<FakeAgentOs> {
  const requests: RecordedRequest[] = []
  const replies = new Map<string, FakeResponse[]>()
  const scripts = new Map<string, StreamScript>()
  let openStreams = 0

  const take = (key: string): FakeResponse | undefined => {
    const queue = replies.get(key)
    if (queue === undefined) return undefined
    return queue.length > 1 ? queue.shift() : queue[0]
  }

  const track = (res: ServerResponse): void => {
    openStreams += 1
    res.on("close", () => {
      openStreams -= 1
    })
  }

  const sendBytes = (res: ServerResponse, { contentType, content, end }: BytesResponse): void => {
    track(res)
    res.writeHead(200, { "content-type": contentType })
    res.write(content)
    if (end === "close") res.end()
  }

  const stream = (
    res: ServerResponse,
    { events, end }: StreamScript,
    lastEventId: string | undefined,
  ): void => {
    // Avant tout write : un id illisible doit finir en 500 `fake_error`, pas en socket coupé
    const floor = lastEventId === undefined ? undefined : BigInt(lastEventId)
    track(res)
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" })
    for (const event of events) {
      // BigInt : les ids d'agent-os sont des entiers jusqu'à 2^63
      if (floor === undefined || "comment" in event || BigInt(event.id) > floor)
        res.write(frame(event))
    }
    if (end === "close") res.end()
    else res.flushHeaders()
  }

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? "GET"
    const path = req.url ?? "/"
    const header = req.headers["last-event-id"]
    const lastEventId = Array.isArray(header) ? header[0] : header
    requests.push({
      method,
      path,
      authorization: req.headers.authorization,
      lastEventId,
      headers: req.headers,
      body: await readBody(req),
    })

    if (req.headers.authorization !== `Bearer ${FAKE_TOKEN}`) {
      sendJson(res, { status: 401, body: { code: "unauthorized", request_id: null } })
      return
    }

    // Le routage ignore la query string (`GET /runs?limit=5` se programme sur `/runs`), l'enregistrement la garde
    const { pathname } = new URL(path, "http://fake.invalid")
    const runId = method === "GET" ? EVENTS_PATH.exec(pathname)?.[1] : undefined
    const script = runId === undefined ? undefined : scripts.get(runId)
    if (script !== undefined) {
      stream(res, script, lastEventId)
      return
    }

    const response = take(`${method} ${pathname}`) ?? {
      status: 404,
      body: { code: "not_found", request_id: null },
    }
    if ("drop" in response) res.socket?.destroy()
    else if ("content" in response) sendBytes(res, response)
    else if (!("hang" in response)) sendJson(res, response)
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      if (res.headersSent) res.destroy()
      else sendJson(res, { status: 500, body: { code: "fake_error", message: String(error) } })
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo

  return {
    url: `http://127.0.0.1:${port}`,
    reply(method, path, response) {
      const key = `${method} ${path}`
      replies.set(key, [...(replies.get(key) ?? []), response])
    },
    script(runId, events, end) {
      scripts.set(runId, { events, end })
    },
    requests,
    reset() {
      replies.clear()
      scripts.clear()
      requests.length = 0
    },
    get openStreams() {
      return openStreams
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        // Un flux en maintien garderait close() en attente
        server.closeAllConnections()
        server.close((error) => {
          if (error === undefined) resolve()
          else reject(error)
        })
      }),
  }
}

/** URL d'un port où rien n'écoute : un serveur TCP nu l'obtient du système puis se ferme. */
export async function closedPortUrl(): Promise<string> {
  const server = createTcpServer()
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  await new Promise((resolve) => server.close(resolve))
  return `http://127.0.0.1:${port}`
}

/** Ce qu'un test programme sur les routes des runs de son faux agent-os ainsi que les envois que celui-ci a reçus. */
export const fakeRunRoutes = (fake: FakeAgentOs) => ({
  replyCreated: (run: RunOut) => {
    fake.reply("POST", "/runs", { status: 201, body: run })
  },
  replyPage: (...items: RunOut[]) => {
    fake.reply("GET", "/runs", { status: 200, body: { items, next_before: null } })
  },
  replyRun: (run: RunOut) => {
    fake.reply("GET", `/runs/${run.id}`, { status: 200, body: run })
  },
  posts: () => fake.requests.filter(({ method }) => method === "POST"),
})

/** `vi.waitFor` sondé toutes les 5 ms : les états observés (connexion fermée, log émis) arrivent en quelques ms. */
export const eventually = <T>(assertion: () => T | Promise<T>): Promise<T> =>
  vi.waitFor(assertion, { interval: 5 })

interface AgentOsConfig {
  AGENT_OS_URL: string
  AGENT_OS_SERVICE_TOKEN: string
}

/** Un faux agent-os par fichier, branché en `beforeEach` sur `config` (le `vi.hoisted` que le `vi.mock("@/env")` du fichier lit). */
export function installFakeAgentOs(config: AgentOsConfig): FakeAgentOs {
  let started: FakeAgentOs | undefined
  const current = (): FakeAgentOs => {
    if (started === undefined) throw new Error("the fake agent-os is not started yet")
    return started
  }

  beforeAll(async () => {
    started = await startFakeAgentOs()
  })
  afterAll(() => current().close())
  beforeEach(() => {
    current().reset()
    config.AGENT_OS_URL = current().url
    config.AGENT_OS_SERVICE_TOKEN = FAKE_TOKEN
  })

  return {
    get url() {
      return current().url
    },
    get requests() {
      return current().requests
    },
    get openStreams() {
      return current().openStreams
    },
    reply: (method, path, response) => {
      current().reply(method, path, response)
    },
    script: (runId, events, end) => {
      current().script(runId, events, end)
    },
    reset: () => {
      current().reset()
    },
    close: () => current().close(),
  }
}
