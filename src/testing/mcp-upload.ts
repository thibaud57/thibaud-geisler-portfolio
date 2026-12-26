import { NextRequest } from "next/server"
import { z } from "zod"

import { PUT } from "@/app/api/mcp/uploads/[ticket]/route"
import type { McpDomain } from "@/lib/mcp-domains"
import { jsonOf, type setupMcpSession } from "@/testing/mcp"
import type { Bytes } from "@/testing/upload"

// Les arguments d'un outil de dépôt sur une fiche, pour un fichier de 1 Mio.
export const uploadArgs = (
  entity: string,
  id: string,
  slot: string,
  contentType = "application/pdf",
) => ({ entity, id, slot, contentType, size: 1024 * 1024 })

type ToolCall = ReturnType<typeof setupMcpSession>["call"]

/** L'adresse que rend l'outil de dépôt du domaine. */
export const ticketUrlOf =
  (domain: McpDomain, call: ToolCall) => async (args: Record<string, unknown>) => {
    const result = await call(`${domain}_upload`, args)
    return z.object({ uploadUrl: z.string() }).parse(jsonOf(result)).uploadUrl
  }

// La vraie route, comme `curl --upload-file` sur l'adresse rendue par l'outil.
export async function putTo(uploadUrl: string, bytes: Bytes) {
  const request = new NextRequest(uploadUrl, {
    method: "PUT",
    headers: { "Content-Length": String(bytes.length) },
    body: bytes,
  })
  const response = await PUT(request, {
    params: Promise.resolve({ ticket: uploadUrl.split("/").at(-1) ?? "" }),
  })
  const body: unknown = await response.json()
  return { status: response.status, body }
}
