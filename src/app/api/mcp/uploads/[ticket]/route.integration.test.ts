import { revalidatePath, revalidateTag } from "next/cache"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { lines, recorder } = vi.hoisted(() => {
  const recorded: Record<string, unknown>[] = []
  // Un enregistreur qui fusionne les liaisons des `child` : une ligne se lit telle que Pino la rendrait.
  const loggerOf = (bindings: Record<string, unknown>): Record<string, unknown> => {
    const line = (level: string) => (fields: Record<string, unknown>) =>
      recorded.push({ level, ...bindings, ...fields })
    return {
      info: line("info"),
      warn: line("warn"),
      error: line("error"),
      child: (extra: Record<string, unknown>) => loggerOf({ ...bindings, ...extra }),
    }
  }
  return { lines: recorded, recorder: loggerOf({}) }
})
vi.mock("@/lib/logger", () => ({ logger: recorder }))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))

import { env } from "@/env"
import { ADMIN_ASSETS_PATH } from "@/lib/admin/routes"
import { FIXED_ASSETS } from "@/lib/assets"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { adminR2, r2 } from "@/lib/r2"
import { rateLimiter } from "@/lib/rate-limiter"
import { portfolioUploads } from "@/server/mcp/portfolio/uploads"
import {
  issueUploadTicket,
  UPLOAD_TICKET_TTL_MS,
  type UploadTicketInput,
} from "@/server/mcp/upload/tickets"
import type { UploadExtension, UploadTarget } from "@/server/mcp/upload/targets"
import { fail } from "@/server/result"
import { objectMatch } from "@/testing/matchers"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedCompany,
  seedProject,
  seedWorkstream,
  seedWorkstreamDeliverable,
} from "@/testing/prisma"
import {
  coverOf,
  coverTarget,
  imageOf,
  logoOf,
  logoTarget,
  mockedAdminR2Send,
  mockedR2Send,
  type Bytes,
} from "@/testing/upload"

import { DELETE, GET, POST, PUT } from "./route"

const send = mockedR2Send()
const sentCommands = () =>
  send.mock.calls.map(([command]) => [command.constructor.name, command.input.Key] as const)

// Les matchers asymétriques de Vitest sont typés `any` : le passage par `unknown` les requalifie.
const containing = (text: string): unknown => expect.stringContaining(text)
const matching = (pattern: RegExp): unknown => expect.stringMatching(pattern)

const MIB = 1024 * 1024
const KEY_ID = "key-1"
const OLD_COVER = "projets/personal/alpha/old-cover.png"

const pdfOf = (size: number): Bytes => {
  const bytes = new Uint8Array(size)
  bytes.set(new TextEncoder().encode("%PDF-1.7\n"))
  return bytes
}

const CV_TARGET = { kind: "file", file: "cv-fr" } as const satisfies UploadTarget

const issue = async (
  target: UploadTarget,
  extension: UploadExtension,
  maxBytes: number,
  now?: Date,
) => {
  const input: UploadTicketInput = {
    domain: "portfolio",
    target,
    extension,
    maxBytes,
    keyId: KEY_ID,
  }
  return (await issueUploadTicket(input, now)).token
}

// Content-Length posé à la main : une `Request` ne le déduit pas du corps, et un test doit pouvoir le fausser.
async function put(
  token: string,
  {
    body,
    length,
    headers = {},
  }: { body?: Bytes; length?: number; headers?: Record<string, string> } = {},
) {
  const request = new NextRequest(new URL(`/api/mcp/uploads/${token}`, env.NEXT_PUBLIC_SITE_URL), {
    method: "PUT",
    headers: new Headers(
      length === undefined ? headers : { ...headers, "Content-Length": String(length) },
    ),
    ...(body === undefined ? {} : { body }),
  })
  const response = await PUT(request, { params: Promise.resolve({ ticket: token }) })
  const json: unknown = await response
    .clone()
    .json()
    .catch(() => null)
  return { response, status: response.status, json }
}

const putFile = (token: string, bytes: Bytes) => put(token, { body: bytes, length: bytes.length })

const ticketRows = () => prisma.mcpUploadTicket.findMany()
const unusedTickets = async () => (await ticketRows()).filter((row) => row.usedAt === null)

let companyId: string

beforeEach(async () => {
  await resetDatabase(["ClientMeta", "Company", "McpUploadTicket", "Project", "ProjectTag", "Tag"])
  rateLimiter.reset()
  lines.length = 0
  companyId = (await seedCompany()).id
  vi.mocked(r2.send).mockResolvedValue({} as never)
})

describe("PUT /api/mcp/uploads/[ticket], accepted files", () => {
  it("replaces the fixed CV and refuses a second use of the address", async () => {
    const token = await issue(CV_TARGET, "pdf", 2 * MIB)
    const pdf = pdfOf(2 * MIB)

    const first = await putFile(token, pdf)
    const second = await putFile(token, pdf)

    expect(first.status).toBe(200)
    expect(first.json).toEqual({
      key: FIXED_ASSETS["cv-fr"],
      path: `/api/assets/${FIXED_ASSETS["cv-fr"]}`,
      cascade: [],
    })
    expect(sentCommands()).toEqual([["PutObjectCommand", FIXED_ASSETS["cv-fr"]]])
    expect(send.mock.calls[0]?.[0].input.ContentType).toBe("application/pdf")
    expect(second.status).toBe(404)
  })

  it("writes a JPEG cover, attaches it, removes the previous cover and invalidates the cache", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha", coverFilename: OLD_COVER })
    const token = await issue(coverTarget(alpha.id), "jpg", 10 * 1024)

    const { status, json } = await putFile(token, await imageOf("jpeg"))

    const key = await coverOf("alpha")
    expect(key).toMatch(/^projets\/personal\/alpha\/cover-[0-9a-f]{12}\.jpg$/)
    expect(status).toBe(200)
    expect(json).toEqual({
      key,
      path: `/api/assets/${key}`,
      cascade: [{ entity: "file", ids: [OLD_COVER] }],
    })
    expect(sentCommands()).toEqual([
      ["PutObjectCommand", key],
      ["DeleteObjectCommand", OLD_COVER],
    ])
    expect(revalidateTag).toHaveBeenCalledWith("projects", "max")
  })

  it("answers with the path of a case study image and writes no column", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha", coverFilename: OLD_COVER })
    const token = await issue(
      { kind: "record", entity: "project", id: alpha.id, slot: "image", name: "Architecture" },
      "png",
      10 * 1024,
    )

    const { status, json } = await putFile(token, await imageOf("png"))

    expect(status).toBe(200)
    expect(json).toEqual({
      key: matching(/^projets\/personal\/alpha\/architecture-[0-9a-f]{12}\.png$/),
      path: matching(/^\/api\/assets\/projets\/personal\/alpha\/architecture-/),
      cascade: [],
    })
    expect(await coverOf("alpha")).toBe(OLD_COVER)
  })

  it("ignores the announced Content-Type header: only the bytes decide", async () => {
    const token = await issue(CV_TARGET, "pdf", MIB)
    const pdf = pdfOf(1024)

    const { status } = await put(token, {
      body: pdf,
      length: pdf.length,
      headers: { "Content-Type": "image/png" },
    })

    expect(status).toBe(200)
  })
})

describe("PUT /api/mcp/uploads/[ticket], refusals that burn the ticket", () => {
  const burnt = [
    [
      "a PNG for a PDF ticket",
      415,
      () => imageOf("png").then((png) => ({ body: png, length: png.length })),
    ],
    [
      "3 MiB for a 2 MiB ticket",
      413,
      () => Promise.resolve({ body: pdfOf(3 * MIB), length: 3 * MIB }),
    ],
    [
      "a body cut before its Content-Length",
      400,
      () => Promise.resolve({ body: pdfOf(1000), length: 2000 }),
    ],
    [
      "a body longer than its Content-Length",
      413,
      () => Promise.resolve({ body: pdfOf(2000), length: 1000 }),
    ],
  ] as const

  it.each(burnt)(
    "answers %s with %i, writes nothing and refuses a retry",
    async (_label, status, build) => {
      const alpha = await seedProject(companyId, { slug: "alpha", coverFilename: OLD_COVER })
      const token = await issue(CV_TARGET, "pdf", 2 * MIB)

      const refused = await put(token, await build())
      const retry = await putFile(token, pdfOf(1024))

      expect(refused.status).toBe(status)
      expect(retry.status).toBe(404)
      expect(retry.json).toEqual({ error: containing("upload tool of its domain again") })
      expect(r2.send).not.toHaveBeenCalled()
      expect(await coverOf(alpha.slug)).toBe(OLD_COVER)
      expect(revalidateTag).not.toHaveBeenCalled()
    },
  )

  it("names the tool to call again in the body of a refusal after consumption", async () => {
    const token = await issue(CV_TARGET, "pdf", 2 * MIB)

    const { json } = await putFile(token, await imageOf("png"))

    expect(json).toEqual({ error: containing("Call portfolio_upload again") })
  })

  it("refuses an SVG as a type the ticket does not announce", async () => {
    const token = await issue(coverTarget("any"), "png", MIB)
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')

    const { status } = await putFile(token, svg)

    expect(status).toBe(415)
    expect(r2.send).not.toHaveBeenCalled()
  })
})

describe("PUT /api/mcp/uploads/[ticket], refusals that keep the ticket", () => {
  it("answers 411 without Content-Length and leaves the ticket usable", async () => {
    const token = await issue(CV_TARGET, "pdf", 2 * MIB)

    const refused = await put(token, { body: pdfOf(1024) })
    const retry = await putFile(token, pdfOf(1024))

    expect(refused.status).toBe(411)
    expect(retry.status).toBe(200)
  })

  it("answers 413 for a size above the cap announced and leaves the ticket usable", async () => {
    const token = await issue(CV_TARGET, "pdf", 2 * MIB)

    const refused = await put(token, { length: MAX_FILE_BYTES + 1 })
    const retry = await putFile(token, pdfOf(1024))

    expect(refused.status).toBe(413)
    expect(retry.status).toBe(200)
    expect(r2.send).toHaveBeenCalledTimes(1)
  })

  it("answers 403 to a foreign Origin and leaves the ticket usable", async () => {
    const token = await issue(CV_TARGET, "pdf", 2 * MIB)
    const pdf = pdfOf(1024)

    const refused = await put(token, {
      body: pdf,
      length: pdf.length,
      headers: { Origin: "https://evil.example" },
    })

    expect(refused.status).toBe(403)
    expect(await unusedTickets()).toHaveLength(1)
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("answers 429 with Retry-After from the 31st request of the minute", async () => {
    const headers = { "X-Forwarded-For": "203.0.113.7" }
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await put("unknown-ticket", { length: 1, body: new Uint8Array(1), headers })
    }
    const token = await issue(CV_TARGET, "pdf", 2 * MIB)

    const refused = await put(token, { length: 1, body: new Uint8Array(1), headers })

    expect(refused.status).toBe(429)
    expect(Number(refused.response.headers.get("Retry-After"))).toBeGreaterThan(0)
    expect(await unusedTickets()).toHaveLength(1)
  })
})

describe("PUT /api/mcp/uploads/[ticket], unusable tickets", () => {
  it("answers 404 for an unknown address, telling to call the upload tool again", async () => {
    const { status, json } = await putFile("unknown-ticket", pdfOf(1024))

    expect(status).toBe(404)
    expect(json).toEqual({ error: containing("upload tool of its domain again") })
    expect(JSON.stringify(json)).not.toContain("portfolio")
  })

  it("answers 404 for an expired ticket and writes nothing", async () => {
    const issuedAt = new Date(Date.now() - UPLOAD_TICKET_TTL_MS - 60_000)
    const token = await issue(CV_TARGET, "pdf", 2 * MIB, issuedAt)

    const { status } = await putFile(token, pdfOf(1024))

    expect(status).toBe(404)
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("answers 404 when the project is gone and leaves no object", async () => {
    const alpha = await seedProject(companyId, { slug: "alpha" })
    const token = await issue(coverTarget(alpha.id), "png", 10 * 1024)
    await prisma.project.delete({ where: { id: alpha.id } })

    const { status, json } = await putFile(token, await imageOf("png"))

    expect(status).toBe(404)
    expect(json).toEqual({ error: containing("portfolio_upload") })
    expect(r2.send).not.toHaveBeenCalled()
  })
})

describe("PUT /api/mcp/uploads/[ticket], outcome of the domain", () => {
  it("answers 422 with the reason of a target that rejects the file", async () => {
    vi.spyOn(portfolioUploads, "store").mockResolvedValueOnce(
      fail({ code: "file_rejected", reason: "The logo is not a readable image." }),
    )
    const token = await issue(CV_TARGET, "pdf", MIB)

    const { status, json } = await putFile(token, pdfOf(1024))

    expect(status).toBe(422)
    expect(json).toEqual({ error: containing("The logo is not a readable image.") })
  })

  it("lets an exception of the domain surface and keeps the ticket burnt", async () => {
    vi.mocked(r2.send).mockRejectedValueOnce(new Error("bucket unreachable"))
    const token = await issue(CV_TARGET, "pdf", MIB)

    await expect(putFile(token, pdfOf(1024))).rejects.toThrow("bucket unreachable")

    expect(await unusedTickets()).toHaveLength(0)
  })
})

describe("PUT /api/mcp/uploads/[ticket], logo of a company", () => {
  const OLD_LOGO = "freelance/crm/entreprises/acme/logo-000000000000.png"
  const adminSend = mockedAdminR2Send()
  const adminCommands = () =>
    adminSend.mock.calls.map(([command]) => [command.constructor.name, command.input.Key] as const)

  const issueLogo = async (id: string, extension: UploadExtension = "png") =>
    (
      await issueUploadTicket({
        domain: "crm",
        target: logoTarget(id),
        extension,
        maxBytes: MIB,
        keyId: KEY_ID,
      })
    ).token

  beforeEach(async () => {
    await prisma.company.update({ where: { id: companyId }, data: { logoFilename: OLD_LOGO } })
    vi.mocked(adminR2.send).mockResolvedValue({} as never)
  })

  it("writes the logo under the folder of the company, attaches it and removes the previous one", async () => {
    const token = await issueLogo(companyId)

    const { status, json } = await putFile(token, await imageOf("png", 64))

    const key = await logoOf("acme")
    expect(key).toMatch(/^freelance\/crm\/entreprises\/acme\/logo-[0-9a-f]{12}\.png$/)
    expect(status).toBe(200)
    expect(json).toEqual({ key, path: null, cascade: [{ entity: "file", ids: [OLD_LOGO] }] })
    expect(adminCommands()).toEqual([
      ["PutObjectCommand", key],
      ["DeleteObjectCommand", OLD_LOGO],
    ])
    expect(r2.send).not.toHaveBeenCalled()
    expect(revalidateTag).toHaveBeenCalledWith("projects", "max")
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ASSETS_PATH)
  })

  it("converts a JPEG to a PNG logo", async () => {
    const token = await issueLogo(companyId, "jpg")

    const { status } = await putFile(token, await imageOf("jpeg", 64))

    expect(status).toBe(200)
    expect(await logoOf("acme")).toMatch(/\/logo-[0-9a-f]{12}\.png$/)
    expect(adminSend.mock.calls[0]?.[0].input.ContentType).toBe("image/png")
  })

  it("renders an SVG logo to a PNG and keeps nothing of the SVG", async () => {
    const token = await issueLogo(companyId, "svg")
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><script>alert(1)</script><rect width="64" height="64" fill="#336699"/></svg>',
    )

    const { status } = await putFile(token, svg)

    expect(status).toBe(200)
    expect(await logoOf("acme")).toMatch(/\/logo-[0-9a-f]{12}\.png$/)
    const put = adminSend.mock.calls[0]?.[0].input
    expect(put?.ContentType).toBe("image/png")
  })

  it("converts a GIF logo to a PNG", async () => {
    const token = await issueLogo(companyId, "gif")

    const { status } = await putFile(token, await imageOf("gif", 64))

    expect(status).toBe(200)
    expect(adminSend.mock.calls[0]?.[0].input.ContentType).toBe("image/png")
  })

  it("refuses PNG bytes sent under an SVG ticket", async () => {
    const token = await issueLogo(companyId, "svg")

    const { status } = await putFile(token, await imageOf("png", 64))

    expect(status).toBe(415)
    expect(adminSend).not.toHaveBeenCalled()
  })

  it("answers 422 with the minimal size for a 16 px image, writes nothing and burns the ticket", async () => {
    const token = await issueLogo(companyId)

    const refused = await putFile(token, await imageOf("png", 16))
    const retry = await putFile(token, await imageOf("png", 64))

    expect(refused.status).toBe(422)
    expect(refused.json).toEqual({
      error: containing("needs at least 32 px"),
    })
    expect(adminSend).not.toHaveBeenCalled()
    expect(await logoOf("acme")).toBe(OLD_LOGO)
    expect(retry.status).toBe(404)
  })

  it("answers 422 asking for a valid image when the logo is beyond what can be decoded", async () => {
    const token = await issueLogo(companyId)
    const oversized = await imageOf("png", 5000)

    const { status, json } = await putFile(token, oversized)

    expect(status).toBe(422)
    expect(json).toEqual({ error: containing("valid PNG, JPG, WebP, GIF, SVG or ICO image") })
    expect(adminSend).not.toHaveBeenCalled()
  })

  it("answers 404 and writes nothing when the company is gone before the upload", async () => {
    const token = await issueLogo(companyId)
    await prisma.company.delete({ where: { id: companyId } })

    const { status, json } = await putFile(token, await imageOf("png", 64))

    expect(status).toBe(404)
    expect(json).toEqual({ error: containing("crm_upload") })
    expect(adminSend).not.toHaveBeenCalled()
  })
})

describe("PUT /api/mcp/uploads/[ticket], logs", () => {
  it("logs a stored file with the key id of the ticket", async () => {
    const token = await issue(CV_TARGET, "pdf", MIB)

    await putFile(token, pdfOf(1024))

    expect(lines).toContainEqual(
      objectMatch({
        level: "info",
        event: "mcp:upload_stored",
        keyId: KEY_ID,
        key: FIXED_ASSETS["cv-fr"],
      }),
    )
  })

  it("logs a refusal after consumption with its reason and the key id", async () => {
    const token = await issue(CV_TARGET, "pdf", MIB)

    await putFile(token, await imageOf("png"))

    expect(lines).toContainEqual(
      objectMatch({
        level: "warn",
        event: "mcp:upload_rejected",
        reason: "type_mismatch",
        keyId: KEY_ID,
      }),
    )
  })

  it("never writes the ticket token in a log line", async () => {
    const unknown = "unknown-ticket-secret"
    const refused = await issue(CV_TARGET, "pdf", MIB)
    const accepted = await issue(CV_TARGET, "pdf", MIB)

    await putFile(unknown, pdfOf(1024))
    await putFile(refused, await imageOf("png"))
    await putFile(accepted, pdfOf(1024))

    expect(lines.length).toBeGreaterThan(0)
    const written = JSON.stringify(lines)
    expect([unknown, refused, accepted].filter((token) => written.includes(token))).toEqual([])
  })
})

describe("/api/mcp/uploads/[ticket], other methods", () => {
  it.each([
    ["GET", GET],
    ["POST", POST],
    ["DELETE", DELETE],
  ])("answers 405 with Allow: PUT to %s", (_method, handler) => {
    const response = handler()

    expect(response.status).toBe(405)
    expect(response.headers.get("Allow")).toBe("PUT")
  })
})

describe("PUT /api/mcp/uploads/[ticket], file of a deliverable", () => {
  const adminSend = mockedAdminR2Send()

  beforeEach(async () => {
    await resetDatabase(["Company", "McpUploadTicket", "Opportunity"])
    vi.mocked(adminR2.send).mockResolvedValue({} as never)
  })

  it("stores the file of a deliverable through its ticket and burns the ticket", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
    const deliverableId = await seedWorkstreamDeliverable(workstreamId, { reference: "DOC-1" })
    const { token } = await issueUploadTicket({
      domain: "missions",
      target: {
        kind: "record",
        entity: "workstream-deliverable",
        id: deliverableId,
        slot: "file",
      },
      extension: "png",
      maxBytes: MIB,
      keyId: KEY_ID,
    })

    const first = await putFile(token, await imageOf("png", 64))
    const second = await putFile(token, await imageOf("png", 64))

    const stored = await prisma.workstreamDeliverable.findUniqueOrThrow({
      where: { id: deliverableId },
    })
    expect(first.status).toBe(200)
    expect(first.json).toEqual({ key: stored.fileKey, path: null, cascade: [] })
    expect(stored.reference).toBeNull()
    expect(adminSend.mock.calls.map(([command]) => command.constructor.name)).toEqual([
      "PutObjectCommand",
    ])
    expect(second.status).toBe(404)
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout")
  })
})
