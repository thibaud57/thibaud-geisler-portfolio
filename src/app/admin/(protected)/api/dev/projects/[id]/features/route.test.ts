import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }))
vi.mock("@/server/agent-os/client", () => ({ listFeatures: vi.fn() }))
vi.mock("@/lib/prisma", async () => {
  const { mockPrismaClient } = await import("@/testing/prisma-mock")
  return { prisma: mockPrismaClient({ devProject: { findUnique: vi.fn() } }) }
})

import { getCurrentUser } from "@/lib/get-current-user"
import { prisma } from "@/lib/prisma"
import { devProjectFeaturesResponseSchema } from "@/lib/schemas/dev-spec-session"
import { listFeatures } from "@/server/agent-os/client"
import { ok } from "@/server/result"
import { rejected, unreachable } from "@/testing/agent-os-fixtures"

import { GET } from "./route"

const read = () =>
  GET(new Request("http://test.invalid/admin/api/dev/projects/d1/features"), {
    params: Promise.resolve({ id: "d1" }),
  })

const bodyOf = async (response: Response) =>
  devProjectFeaturesResponseSchema.parse(await response.json())

const storedProject = (repo: string | null, ...subprojects: string[]) => {
  vi.mocked(prisma.devProject.findUnique).mockResolvedValue({
    repo,
    cards: subprojects.map((subproject) => ({ subproject })),
  } as never)
}

const feature = (title: string, slug: string, section: "mvp" | "post_mvp" = "mvp") => ({
  title,
  slug,
  section,
  number: 1,
})

beforeEach(() => {
  storedProject("acme/agent-veille")
  vi.mocked(listFeatures).mockResolvedValue(ok([feature("Collecte", "collecte")]))
})

describe("GET /admin/api/dev/projects/[id]/features", () => {
  it("refuses an unauthenticated read before reading the project", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    const response = read()

    await expect(response).rejects.toThrow("unauthorized")
    expect(prisma.devProject.findUnique).not.toHaveBeenCalled()
  })

  it("marks the features that already have cards", async () => {
    storedProject("acme/agent-veille", "collecte/01-schema", "collecte/02-ecran")
    vi.mocked(listFeatures).mockResolvedValue(
      ok([feature("Collecte", "collecte"), feature("Alertes", "alertes", "post_mvp")]),
    )

    const response = await read()

    expect(listFeatures).toHaveBeenCalledWith("acme/agent-veille")
    expect(await bodyOf(response)).toEqual({
      ok: true,
      features: [
        { title: "Collecte", section: "mvp", hasCards: true },
        { title: "Alertes", section: "post_mvp", hasCards: false },
      ],
    })
  })

  it("says the repository has no brainstorm", async () => {
    vi.mocked(listFeatures).mockResolvedValue(rejected("brainstorm_not_found", 404))

    const response = await read()

    expect(response.status).toBe(200)
    expect(await bodyOf(response)).toEqual({ ok: false, reason: "no_brainstorm" })
  })

  it("says the features are unavailable when agent-os does not answer", async () => {
    vi.mocked(listFeatures).mockResolvedValue(unreachable())

    const response = await read()

    expect(response.status).toBe(503)
    expect(await bodyOf(response)).toEqual({ ok: false, reason: "unavailable" })
  })

  it("finds nothing for a project without repository", async () => {
    storedProject(null)

    const response = await read()

    expect(response.status).toBe(404)
    expect(listFeatures).not.toHaveBeenCalled()
  })
})
