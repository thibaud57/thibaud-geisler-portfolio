import "server-only"

import { createHash, randomBytes } from "node:crypto"

import { z } from "zod"

import { MCP_DOMAINS, type McpDomain } from "@/lib/mcp-domains"
import { prisma } from "@/lib/prisma"

import { mimeOf } from "@/lib/file-types"

import {
  UPLOAD_CONTENT_TYPES,
  type UploadExtension,
  type UploadTarget,
  uploadTargetSchema,
  uploadTypeCodec,
} from "./targets"

export const UPLOAD_TICKET_TTL_MS = 600_000

export interface UploadTicketInput {
  readonly domain: McpDomain
  readonly target: UploadTarget
  readonly extension: UploadExtension
  readonly maxBytes: number
  readonly keyId: string | undefined
}

// Lue de la base : reparsée à la frontière plutôt que castée. La colonne garde le type MIME, le ticket l'extension.
const consumedTicketSchema = z
  .object({
    domain: z.enum(MCP_DOMAINS),
    target: uploadTargetSchema,
    contentType: uploadTypeCodec(z.enum(UPLOAD_CONTENT_TYPES)),
    maxBytes: z.number().int(),
    keyId: z.string().nullable(),
  })
  .transform(({ contentType, ...ticket }) => ({ ...ticket, extension: contentType }))

export type ConsumedUploadTicket = Readonly<z.output<typeof consumedTicketSchema>>

// Le jeton est un secret porteur : seule son empreinte touche la base.
const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex")

export async function issueUploadTicket(
  input: UploadTicketInput,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url")
  const expiresAt = new Date(now.getTime() + UPLOAD_TICKET_TTL_MS)

  // En séquence : une purge en échec ne doit pas laisser derrière elle un ticket jamais rendu à l'agent.
  await prisma.mcpUploadTicket.deleteMany({ where: { expiresAt: { lte: now } } })
  await prisma.mcpUploadTicket.create({
    data: {
      tokenHash: hashToken(token),
      domain: input.domain,
      target: input.target,
      contentType: mimeOf(input.extension),
      maxBytes: input.maxBytes,
      keyId: input.keyId,
      expiresAt,
    },
  })

  return { token, expiresAt }
}

// Un seul UPDATE conditionnel : deux consommations concurrentes ne gagnent jamais toutes les deux, sans verrou explicite.
export async function consumeUploadTicket(
  token: string,
  now: Date = new Date(),
): Promise<ConsumedUploadTicket | null> {
  const rows = await prisma.mcpUploadTicket.updateManyAndReturn({
    where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
    select: { domain: true, target: true, contentType: true, maxBytes: true, keyId: true },
  })

  return rows.length === 0 ? null : consumedTicketSchema.parse(rows[0])
}
