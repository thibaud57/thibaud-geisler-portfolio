import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { createMcpHandler, type McpHttpHandler } from "@modelcontextprotocol/server"
import { afterEach, beforeEach, expect } from "vitest"
import { z } from "zod"

import type { McpDomain } from "@/lib/mcp-domains"
import { prisma } from "@/lib/prisma"
import { buildServer } from "@/server/mcp/server"

const authInfo = {
  token: "tgp_test",
  clientId: "key-1",
  scopes: ["read", "write"],
  extra: { requestId: "req-1", ipHash: "abcd1234" },
}

export type ToolResult = Awaited<ReturnType<Client["callTool"]>>

export function textOf(result: ToolResult): string {
  const [block] = result.content
  return block?.type === "text" ? block.text : ""
}

// Instant rendu à l'heure de Paris, décalage d'été (+02:00) ou d'hiver (+01:00).
export const ISO_INSTANT: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+0[12]:00$/,
)

export function jsonOf(result: ToolResult): unknown {
  return JSON.parse(textOf(result))
}

// Un identifiant bien formé qu'aucune fiche ne porte.
export const MISSING_ID = "0193c0de-0000-7000-8000-000000000001"

export const deleteArgs = (entity: string, id: string, label: string) => ({ entity, id, label })

export const deletedSchema = z.object({
  deleted: z.object({ entity: z.string(), id: z.string(), label: z.string() }),
  cascade: z.array(z.object({ entity: z.string(), ids: z.array(z.string()) })),
})

export const ticketCount = () => prisma.mcpUploadTicket.count()

// Client connecté au vrai handler du domaine, sans serveur ni port, avec l'authInfo que la route pose après la clé.
export function setupMcpSession(domain: McpDomain) {
  let handler: McpHttpHandler
  let client: Client

  beforeEach(async () => {
    // Un handler par test : handler.close() est définitif
    handler = createMcpHandler(() => buildServer(domain))
    client = new Client(
      { name: "test", version: "1.0.0" },
      { versionNegotiation: { mode: "auto" } },
    )
    await client.connect(
      new StreamableHTTPClientTransport(new URL("http://test.invalid/mcp"), {
        fetch: (url, init) => handler.fetch(new Request(url, init), { authInfo }),
      }),
    )
  })

  afterEach(async () => {
    await client.close()
    await handler.close()
  })

  return {
    client: () => client,
    call: (name: string, args: Record<string, unknown>) =>
      client.callTool({ name, arguments: args }),
  }
}
