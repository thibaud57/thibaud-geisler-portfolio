import { GetObjectCommand, NoSuchKey, S3ServiceException } from "@aws-sdk/client-s3"
import { afterEach, describe, expect, it, vi } from "vitest"

import { GET } from "@/app/api/assets/[...path]/route"
import { objectMatch } from "@/testing/matchers"
import { prisma } from "@/lib/prisma"
import { adminR2, r2 } from "@/lib/r2"

vi.mock("@/lib/r2", () => ({
  r2: { send: vi.fn() },
  R2_BUCKET: "test-bucket",
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/prisma", () => ({
  prisma: { company: { findFirst: vi.fn(() => null) } },
}))

const PNG_1X1 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x62, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
])

function toReadableStream(data: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(data)
      controller.close()
    },
  })
}

function mockObject(client: typeof r2, data: Uint8Array) {
  vi.mocked(client.send).mockResolvedValueOnce({
    Body: { transformToWebStream: () => toReadableStream(data) },
  } as never)
}

function notModified(etag?: string): S3ServiceException {
  const error = new S3ServiceException({
    name: "NotModified",
    $fault: "client",
    $metadata: { httpStatusCode: 304 },
  })
  // Le constructeur ignore `$response` : le SDK le pose après coup en désérialisant la réponse.
  error.$response = { statusCode: 304, headers: etag === undefined ? {} : { etag } }
  return error
}

async function callRoute(segments: string[], headers?: HeadersInit): Promise<Response> {
  const url = `http://localhost:3000/api/assets/${segments.join("/")}`
  const request = new Request(url, { headers })
  return GET(request, { params: Promise.resolve({ path: segments }) })
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("GET /api/assets/[...path]", () => {
  it("returns 400 on an invalid path without calling r2.send", async () => {
    const response = await callRoute(["malware.exe"])

    expect(response.status).toBe(400)
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("returns 404 when R2 raises NoSuchKey", async () => {
    vi.mocked(r2.send).mockRejectedValueOnce(
      new NoSuchKey({ message: "The specified key does not exist.", $metadata: {} }),
    )

    const response = await callRoute(["absent.png"])

    expect(response.status).toBe(404)
  })

  it("returns 200 with the Content-Type derived from the extension and the body streamed from R2", async () => {
    mockObject(r2, PNG_1X1)

    const response = await callRoute(["test.png"])

    expect(response.status).toBe(200)
    expect(response.headers.get("Content-Type")).toBe("image/png")
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff")
    const body = Buffer.from(await response.arrayBuffer())
    expect(body.equals(PNG_1X1)).toBe(true)
    const command = vi.mocked(r2.send).mock.calls[0]?.[0] as GetObjectCommand
    expect(command).toBeInstanceOf(GetObjectCommand)
    expect(command.input).toEqual({ Bucket: "test-bucket", Key: "test.png" })
  })

  it("sends Cache-Control no-cache in development for a root PNG", async () => {
    mockObject(r2, PNG_1X1)
    vi.stubEnv("NODE_ENV", "development")

    const response = await callRoute(["test.png"])

    expect(response.headers.get("Cache-Control")).toBe("no-cache, no-store, must-revalidate")
  })

  it("sends Cache-Control immutable on a project key in production", async () => {
    mockObject(r2, PNG_1X1)
    vi.stubEnv("NODE_ENV", "production")

    const response = await callRoute(["projets", "client", "acme", "cover.png"])

    expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable")
  })

  it("sends Cache-Control no-cache and the R2 ETag on a fixed key in production", async () => {
    vi.mocked(r2.send).mockResolvedValueOnce({
      Body: { transformToWebStream: () => toReadableStream(PNG_1X1) },
      ETag: '"cv-v1"',
    } as never)
    vi.stubEnv("NODE_ENV", "production")

    const response = await callRoute(["documents", "cv", "cv-acme-fr.pdf"])

    expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toBe("no-cache")
    expect(response.headers.get("ETag")).toBe('"cv-v1"')
  })

  it("answers 304 with the ETag when a fixed key matches If-None-Match", async () => {
    vi.mocked(r2.send).mockRejectedValueOnce(notModified('"cv-v1"'))
    vi.stubEnv("NODE_ENV", "production")

    const response = await callRoute(["documents", "cv", "cv-acme-fr.pdf"], {
      "If-None-Match": '"cv-v1"',
    })

    expect(response.status).toBe(304)
    expect(response.headers.get("ETag")).toBe('"cv-v1"')
    expect(response.headers.get("Cache-Control")).toBe("no-cache")
    const command = vi.mocked(r2.send).mock.calls[0]?.[0] as GetObjectCommand
    expect(command.input).toEqual({
      Bucket: "test-bucket",
      Key: "documents/cv/cv-acme-fr.pdf",
      IfNoneMatch: '"cv-v1"',
    })
  })

  it("answers 304 with the ETag of R2 when the request sent a list of validators", async () => {
    vi.mocked(r2.send).mockRejectedValueOnce(notModified('"v2"'))
    vi.stubEnv("NODE_ENV", "production")

    const response = await callRoute(["documents", "cv", "cv-acme-fr.pdf"], {
      "If-None-Match": '"v1", "v2"',
    })

    expect(response.status).toBe(304)
    expect(response.headers.get("ETag")).toBe('"v2"')
  })

  it("answers 304 without ETag when R2 sent none", async () => {
    vi.mocked(r2.send).mockRejectedValueOnce(notModified())
    vi.stubEnv("NODE_ENV", "production")

    const response = await callRoute(["documents", "cv", "cv-acme-fr.pdf"], {
      "If-None-Match": "*",
    })

    expect(response.status).toBe(304)
    expect(response.headers.has("ETag")).toBe(false)
    expect(response.headers.get("Cache-Control")).toBe("no-cache")
  })

  it("keeps a 200 with the one-year cache for a project key sent with If-None-Match", async () => {
    mockObject(r2, PNG_1X1)
    vi.stubEnv("NODE_ENV", "production")

    const response = await callRoute(["projets", "client", "acme", "cover.png"], {
      "If-None-Match": '"cover-v1"',
    })

    expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable")
    const command = vi.mocked(r2.send).mock.calls[0]?.[0] as GetObjectCommand
    expect(command.input).toEqual({ Bucket: "test-bucket", Key: "projets/client/acme/cover.png" })
  })

  it("rethrows an S3 error that is not a 304", async () => {
    vi.mocked(r2.send).mockRejectedValueOnce(
      new S3ServiceException({
        name: "InternalError",
        $fault: "server",
        $metadata: { httpStatusCode: 500 },
      }),
    )

    await expect(callRoute(["documents", "cv", "cv-acme-fr.pdf"])).rejects.toThrow()
  })

  it("serves the logo of a company with a published project from the admin bucket, uncached", async () => {
    vi.mocked(prisma.company.findFirst).mockResolvedValueOnce({ id: "acme" } as never)
    mockObject(adminR2, PNG_1X1)
    vi.stubEnv("NODE_ENV", "production")

    const response = await callRoute(["freelance", "crm", "entreprises", "acme", "logo.png"])

    expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toBe("no-cache, no-store, must-revalidate")
    expect(prisma.company.findFirst).toHaveBeenCalledWith(
      objectMatch({
        where: {
          logoFilename: "freelance/crm/entreprises/acme/logo.png",
          clientMetas: { some: { project: { status: "PUBLISHED" } } },
        },
      }),
    )
    const command = vi.mocked(adminR2.send).mock.calls[0]?.[0] as GetObjectCommand
    expect(command.input).toEqual({
      Bucket: "test-admin-bucket",
      Key: "freelance/crm/entreprises/acme/logo.png",
    })
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("returns 404 without reading R2 for the logo of a company without a published project", async () => {
    const response = await callRoute(["freelance", "crm", "entreprises", "prospect", "logo.png"])

    expect(response.status).toBe(404)
    expect(adminR2.send).not.toHaveBeenCalled()
    expect(r2.send).not.toHaveBeenCalled()
  })

  it("serves no other freelance/ key from the admin bucket", async () => {
    vi.mocked(r2.send).mockRejectedValueOnce(
      new NoSuchKey({ message: "The specified key does not exist.", $metadata: {} }),
    )

    const response = await callRoute(["freelance", "administration", "contrat.pdf"])

    expect(response.status).toBe(404)
    expect(adminR2.send).not.toHaveBeenCalled()
  })
})
