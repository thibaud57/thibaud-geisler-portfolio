import "server-only"
import type { McpServer, ServerContext } from "@modelcontextprotocol/server"
import { z } from "zod"

import { env } from "@/env"
import { MAX_ASSET_BYTES, MAX_ASSET_MEBIBYTES } from "@/lib/asset-keys"
import type { McpDomain } from "@/lib/mcp-domains"
import type { ToolText } from "@/server/mcp/entity-definition"
import type { McpLogger } from "@/server/mcp/logger"
import { guardTool, toolError, toolJson } from "@/server/mcp/results"

import {
  UPLOAD_CONTENT_TYPES,
  type DomainUploads,
  type UploadContentType,
  type UploadTarget,
  uploadTargetSchema,
} from "./targets"
import { issueUploadTicket } from "./tickets"

interface UploadToolOptions {
  prefix: McpDomain
  uploads: DomainUploads
  text: ToolText
  inputSchema: UploadInputSchema
  logger: (ctx: ServerContext) => McpLogger
}

// Construit une fois par domaine par l'appelant : le serveur MCP, lui, est neuf à chaque requête.
export const uploadInputSchemaOf = (prefix: McpDomain, entities: DomainUploads["entities"]) =>
  z
    .strictObject({
      entity: z
        .enum(entities)
        .optional()
        .describe("Type of record that takes the file, with id and slot. Leave out with file."),
      id: z
        .string()
        .min(1)
        .optional()
        .describe(`Id of the record. Get it from ${prefix}_search first. Leave out with file.`),
      slot: z
        .string()
        .min(1)
        .optional()
        .describe("Which file of the record the upload replaces or adds. Leave out with file."),
      name: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Short label of an added file, made part of its file name. Only for a slot that adds files.",
        ),
      file: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Name of a fixed file of the site to replace. Leave out entity, id and slot with it.",
        ),
      contentType: z
        .enum(UPLOAD_CONTENT_TYPES, {
          error: `contentType must be one of ${UPLOAD_CONTENT_TYPES.join(", ")} (no SVG).`,
        })
        .describe("Type of the file you will send. The real content must match it."),
      size: z
        .number({ error: "size is the size of the file in bytes." })
        .int()
        .min(1, { error: "size is the size of the file in bytes, at least 1." })
        .max(MAX_ASSET_BYTES, {
          error: `size is at most ${MAX_ASSET_BYTES} bytes (${MAX_ASSET_MEBIBYTES} MiB): send a smaller file.`,
        })
        .describe(
          `Size of the file in bytes, at most ${MAX_ASSET_BYTES} (${MAX_ASSET_MEBIBYTES} MiB).`,
        ),
    })
    // Racine plate : une union ne montrerait à Claude Code que sa première branche.
    .superRefine(({ entity, id, slot, name, file }, ctx) => {
      const hasRecordPart = [entity, id, slot, name].some((part) => part !== undefined)
      if (file !== undefined && hasRecordPart) {
        ctx.addIssue({
          code: "custom",
          message:
            "Pass file (a fixed file of the site) or entity, id and slot (a file of a record), not both.",
        })
      }
      if (file === undefined && [entity, id, slot].some((part) => part === undefined)) {
        ctx.addIssue({
          code: "custom",
          message:
            "Pass file (a fixed file of the site), or entity, id and slot (a file of a record).",
        })
      }
    })

type UploadInputSchema = ReturnType<typeof uploadInputSchemaOf>
type UploadInput = z.output<UploadInputSchema>

const targetOf = ({ entity, id, slot, name, file }: UploadInput): UploadTarget =>
  uploadTargetSchema.parse(
    file === undefined ? { kind: "record", entity, id, slot, name } : { kind: "file", file },
  )

// Un type que la cible n'accepte pas se refuse ici, avant tout accès à la base ; une cible inconnue est laissée à `check`, qui la nomme.
function contentTypeRefusal(
  uploads: DomainUploads,
  target: UploadTarget,
  contentType: UploadContentType,
): string | null {
  // Clés propres seulement : un nom hérité (`constructor`, `__proto__`) venu de l'agent n'est pas une cible.
  if (target.kind === "file") {
    const expected = Object.hasOwn(uploads.files, target.file)
      ? uploads.files[target.file]
      : undefined
    return expected === undefined || expected === contentType
      ? null
      : `The file "${target.file}" takes ${expected}, not ${contentType}: call again with contentType ${expected}.`
  }
  const accepted = Object.hasOwn(uploads.slots, target.slot)
    ? uploads.slots[target.slot]
    : undefined
  return accepted === undefined || accepted.includes(contentType)
    ? null
    : `The slot "${target.slot}" takes ${accepted.join(", ")}, not ${contentType}: call again with one of them.`
}

const uploadCommand = (uploadUrl: string): string =>
  `curl --fail-with-body --upload-file "<path of the local file>" "${uploadUrl}"`

export function registerUploadTool(
  server: McpServer,
  { prefix, uploads, text, inputSchema, logger }: UploadToolOptions,
): void {
  server.registerTool(
    `${prefix}_upload`,
    {
      title: text.title,
      description: `${text.description} ${uploads.docs}`,
      inputSchema,
      annotations: { destructiveHint: true },
    },
    (args, ctx) => {
      const log = logger(ctx)
      return guardTool(
        log,
        {
          event: "mcp:upload_failed",
          message: `The upload ticket could not be issued because of an internal error. Call ${prefix}_upload again once; if it fails again, stop and report the error.`,
        },
        async () => {
          const target = targetOf(args)
          const refusal =
            contentTypeRefusal(uploads, target, args.contentType) ??
            (await uploads.check(target, args.contentType))
          if (refusal !== null) return { kind: "refused" as const, refusal }

          const ticket = await issueUploadTicket({
            domain: prefix,
            target,
            contentType: args.contentType,
            maxBytes: args.size,
            keyId: ctx.http?.authInfo?.clientId,
          })
          return { kind: "issued" as const, target, ticket }
        },
        (outcome) => {
          if (outcome.kind === "refused") return toolError(outcome.refusal)

          const { target, ticket } = outcome
          // Le jeton ne sort que dans l'adresse rendue : ni log, ni message d'erreur.
          log.info({ event: "mcp:upload_ticket_issued", target })
          const uploadUrl = new URL(`/api/mcp/uploads/${ticket.token}`, env.NEXT_PUBLIC_SITE_URL)
            .href
          return toolJson({
            uploadUrl,
            expiresAt: ticket.expiresAt,
            maxBytes: args.size,
            command: uploadCommand(uploadUrl),
          })
        },
      )
    },
  )
}
