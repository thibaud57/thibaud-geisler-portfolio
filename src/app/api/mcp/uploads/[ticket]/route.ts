import { originValidationResponse } from "@modelcontextprotocol/server"
import type { NextRequest } from "next/server"

import { assertNever } from "@/lib/assert-never"
import { MAX_FILE_BYTES, MAX_FILE_MEBIBYTES } from "@/lib/file-limits"
import { mimeOf } from "@/lib/file-types"
import { rateLimiter } from "@/lib/rate-limiter"
import { contentLengthSchema } from "@/lib/schemas/content-length"
import { extractClientIp } from "@/lib/server-utils"
import { checkDeposit } from "@/server/file-proof"
import { ALLOWED_ORIGIN_HOSTNAMES } from "@/server/mcp/allowed-origins"
import { createMcpLogger, createMcpRequestContext } from "@/server/mcp/logger"
import { uploadsOf } from "@/server/mcp/upload/registry"
import { consumeUploadTicket } from "@/server/mcp/upload/tickets"

const IP_RATE_LIMIT = { max: 30, windowMs: 60_000 }

// Les motifs que PRODUCTION.md documente pour `mcp:upload_rejected`, hors ceux d'avant la lecture du ticket.
type TicketRefusalReason =
  "too_large" | "length_mismatch" | "type_mismatch" | "target_gone" | "file_rejected"

const reply = (error: string, status: number, headers?: HeadersInit): Response =>
  Response.json({ error }, { status, headers })

type BodyRead = { kind: "read"; bytes: Uint8Array } | { kind: "too_long" } | { kind: "short" }

// Le corps est borné à `length` octets avant d'être tamponné : un corps plus long que son en-tête n'est jamais lu en entier.
async function readBody(
  body: ReadableStream<Uint8Array> | null,
  length: number,
): Promise<BodyRead> {
  const bytes = new Uint8Array(length)
  if (body === null) return length === 0 ? { kind: "read", bytes } : { kind: "short" }

  const reader = body.getReader()
  let received = 0
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    if (received + chunk.value.length > length) {
      await reader.cancel()
      return { kind: "too_long" }
    }
    bytes.set(chunk.value, received)
    received += chunk.value.length
  }
  return received === length ? { kind: "read", bytes } : { kind: "short" }
}

export async function PUT(
  request: NextRequest,
  { params }: RouteContext<"/api/mcp/uploads/[ticket]">,
): Promise<Response> {
  const ip = extractClientIp(request.headers.get("x-forwarded-for"))
  const log = createMcpLogger(createMcpRequestContext(ip))

  // Hors du matcher de src/proxy.ts (`/api`) : le jeton de l'adresse est le seul justificatif de cette route.
  const originRejection = originValidationResponse(request, ALLOWED_ORIGIN_HOSTNAMES)
  if (originRejection) {
    log.warn({ event: "mcp:upload_rejected", reason: "origin" })
    return originRejection
  }

  const { allowed, retryAfterSeconds } = rateLimiter.check(`mcp-upload:${ip}`, IP_RATE_LIMIT)
  if (!allowed) {
    log.warn({ event: "rate_limit:exceeded", limit: "ip" })
    return reply("Too many upload requests: wait before sending again.", 429, {
      "Retry-After": String(retryAfterSeconds),
    })
  }

  const announced = contentLengthSchema.safeParse(request.headers.get("content-length"))
  if (!announced.success) {
    log.warn({ event: "mcp:upload_rejected", reason: "length_required" })
    return reply("Content-Length is required: send the file with curl --upload-file.", 411)
  }
  if (announced.data > MAX_FILE_BYTES) {
    log.warn({ event: "mcp:upload_rejected", reason: "too_large" })
    return reply(`The file exceeds ${MAX_FILE_MEBIBYTES} MiB: send a smaller file.`, 413)
  }

  // Le jeton ne sort jamais de cette ligne : ni log, ni message d'erreur.
  const { ticket: token } = await params
  const ticket = await consumeUploadTicket(token)
  if (ticket === null) {
    log.warn({ event: "mcp:upload_rejected", reason: "ticket_unusable" })
    return reply(
      "This upload address is unknown, expired or already used: call the upload tool of its domain again (named <domain>_upload) to get a new one.",
      404,
    )
  }

  const ticketLog = log.child({ domain: ticket.domain, keyId: ticket.keyId })
  const uploads = uploadsOf(ticket.domain)
  if (uploads === undefined) {
    throw new Error(`The domain ${ticket.domain} has a ticket but no upload targets`)
  }
  const callAgain = `Call ${ticket.domain}_upload again to get a new upload address.`
  const refuse = (reason: TicketRefusalReason, error: string, status: number): Response => {
    ticketLog.warn({ event: "mcp:upload_rejected", reason })
    return reply(`${error} ${callAgain}`, status)
  }

  if (announced.data > ticket.maxBytes) {
    return refuse(
      "too_large",
      `The file is larger than the ${ticket.maxBytes} bytes announced to the upload tool.`,
      413,
    )
  }

  const body = await readBody(request.body, announced.data)
  switch (body.kind) {
    case "too_long":
      return refuse("too_large", "The body is longer than its Content-Length.", 413)
    case "short":
      return refuse("length_mismatch", "The body is shorter than its Content-Length.", 400)
    case "read":
      break
    default:
      return assertNever(body)
  }

  const deposit = await checkDeposit(
    { size: body.bytes.byteLength, read: () => Promise.resolve(body.bytes) },
    ticket.extension,
  )
  if (!deposit.ok) {
    switch (deposit.error.code) {
      case "file_too_large":
        return refuse("too_large", `The file exceeds ${MAX_FILE_MEBIBYTES} MiB.`, 413)
      // Un corps vide n'est jamais le fichier annoncé : même refus qu'un contenu d'un autre type.
      case "file_empty":
      case "file_type_mismatch":
        return refuse("type_mismatch", `The content is not ${mimeOf(ticket.extension)}.`, 415)
      default:
        return assertNever(deposit.error)
    }
  }

  const stored = await uploads.store(ticket.target, {
    bytes: deposit.value,
    extension: ticket.extension,
  })
  if (stored.ok) {
    ticketLog.info({ event: "mcp:upload_stored", key: stored.value.key })
    return Response.json(stored.value)
  }

  switch (stored.error.code) {
    case "target_gone":
      return refuse(
        "target_gone",
        `The target of this upload no longer exists: check it with ${ticket.domain}_search.`,
        404,
      )
    case "file_rejected":
      return refuse("file_rejected", stored.error.reason, 422)
    default:
      return assertNever(stored.error)
  }
}

const methodNotAllowed = () => new Response(null, { status: 405, headers: { Allow: "PUT" } })

export const GET = methodNotAllowed
export const POST = methodNotAllowed
export const DELETE = methodNotAllowed
