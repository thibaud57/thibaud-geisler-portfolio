import { beforeEach, describe, expect, it } from "vitest"

import { prisma, resetDatabase } from "@/testing/prisma"

import type { UploadTarget } from "./targets"
import { consumeUploadTicket, issueUploadTicket, UPLOAD_TICKET_TTL_MS } from "./tickets"

const NOW = new Date("2026-12-01T10:00:00Z")

const COVER_TARGET: UploadTarget = {
  kind: "record",
  entity: "project",
  id: "project-1",
  slot: "cover",
}

const ticketInput = {
  domain: "portfolio",
  target: COVER_TARGET,
  contentType: "image/png",
  maxBytes: 2_000_000,
  keyId: "key-1",
} as const

beforeEach(async () => {
  await resetDatabase(["McpUploadTicket"])
})

describe("issueUploadTicket", () => {
  it("expires the ticket after the time to live", async () => {
    const { expiresAt } = await issueUploadTicket(ticketInput, NOW)

    expect(expiresAt.getTime()).toBe(NOW.getTime() + UPLOAD_TICKET_TTL_MS)
  })

  it("stores only the hash of the token", async () => {
    const { token } = await issueUploadTicket(ticketInput, NOW)

    const [{ row }] = await prisma.$queryRaw<[{ row: string }]>`
      SELECT row_to_json(t)::text AS row FROM "public"."McpUploadTicket" t`

    expect(row).not.toContain(token)
  })

  it("purges expired tickets when issuing a new one", async () => {
    const expired = await issueUploadTicket(ticketInput, NOW)
    const later = new Date(expired.expiresAt.getTime() + 1)

    await issueUploadTicket(ticketInput, later)

    expect(await prisma.mcpUploadTicket.count()).toBe(1)
  })
})

describe("consumeUploadTicket", () => {
  it("returns what was issued", async () => {
    const { token } = await issueUploadTicket(ticketInput, NOW)

    const consumed = await consumeUploadTicket(token, NOW)

    expect(consumed).toEqual({
      domain: "portfolio",
      target: COVER_TARGET,
      contentType: "image/png",
      maxBytes: 2_000_000,
      keyId: "key-1",
    })
  })

  it("consumes a ticket once", async () => {
    const { token } = await issueUploadTicket(ticketInput, NOW)
    await consumeUploadTicket(token, NOW)

    const second = await consumeUploadTicket(token, NOW)

    expect(second).toBeNull()
  })

  it("lets only one of two concurrent consumptions succeed", async () => {
    const { token } = await issueUploadTicket(ticketInput, NOW)

    const results = await Promise.all([
      consumeUploadTicket(token, NOW),
      consumeUploadTicket(token, NOW),
    ])

    expect(results.filter((result) => result !== null)).toHaveLength(1)
  })

  it("refuses an expired ticket", async () => {
    const { token, expiresAt } = await issueUploadTicket(ticketInput, NOW)

    const consumed = await consumeUploadTicket(token, expiresAt)

    expect(consumed).toBeNull()
  })

  it("refuses an unknown token", async () => {
    const consumed = await consumeUploadTicket("unknown-token", NOW)

    expect(consumed).toBeNull()
  })

  it("returns a null key id when the ticket was issued without a key", async () => {
    const { token } = await issueUploadTicket({ ...ticketInput, keyId: undefined }, NOW)

    const consumed = await consumeUploadTicket(token, NOW)

    expect(consumed).toMatchObject({ keyId: null })
  })
})
