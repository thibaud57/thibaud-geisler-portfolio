import { beforeEach, describe, expect, it, vi } from "vitest"

import { DEV_PROJECT_DETAILS_TEMPLATE } from "@/lib/dev/details-template"
import { devProjectIdSchema, projectIdSchema, type DevProjectId } from "@/lib/ids"
import type { DevProjectInput } from "@/lib/schemas/dev-project"
import { listRepos } from "@/server/agent-os/client"
import { findDevProjectForAdmin } from "@/server/queries/dev-projects"
import { installedRepos } from "@/testing/agent-os-fixtures"
import { constraintViolation } from "@/testing/matchers"
import {
  linkPublicProject,
  prisma,
  rejectNextTransactionWrite,
  resetDatabase,
  seedDevAudit,
  seedDevCard,
  seedDevProject,
  seedDevSpecSession,
  seedPublicProjects,
  storedRecordVersion,
} from "@/testing/prisma"

import { createDevProject, deleteDevProject, updateDevProject } from "./dev-projects"

vi.mock("@/server/agent-os/client", () => ({ listRepos: vi.fn() }))

const REPO = "acme/agent-veille"

function input(overrides: Partial<DevProjectInput> = {}): DevProjectInput {
  return {
    name: "Agent de veille",
    description: "Veille automatisée pour Acme",
    status: "CONCEPTION",
    repo: null,
    publicProjectIds: [],
    details: null,
    siteUrl: null,
    ...overrides,
  }
}

const storedProject = (id: DevProjectId) =>
  prisma.devProject.findUniqueOrThrow({
    where: { id },
    include: { publicProjects: { orderBy: { projectId: "asc" } } },
  })

const linkedIds = async (id: DevProjectId) =>
  (await storedProject(id)).publicProjects.map((link) => link.projectId)

const publicRows = () => prisma.project.findMany({ orderBy: { id: "asc" } })

beforeEach(async () => {
  await resetDatabase(["Company", "DevProject", "Project"])
  vi.mocked(listRepos).mockResolvedValue(installedRepos(REPO))
})

describe("createDevProject", () => {
  it("saves the exact name of a repository sent in another case", async () => {
    const created = await createDevProject(input({ repo: "Acme/Agent-Veille" }))

    const id = devProjectIdSchema.parse(created.ok && created.value.id)
    expect((await storedProject(id)).repo).toBe(REPO)
  })

  it.each([
    {
      refused: "a repository missing from the GitHub App",
      sent: () => Promise.resolve({ repo: "acme/unknown" }),
      code: "repo_not_in_app",
    },
    {
      refused: "a client project",
      sent: async () => ({ publicProjectIds: await seedPublicProjects("CLIENT") }),
      code: "public_project_client",
    },
    {
      refused: "an unknown public project",
      sent: () => Promise.resolve({ publicProjectIds: [projectIdSchema.parse("missing-project")] }),
      code: "public_project_not_found",
    },
  ])("refuses $refused", async ({ sent, code }) => {
    const overrides = await sent()

    const created = await createDevProject(input(overrides))

    expect(created).toEqual({ ok: false, error: { code } })
    expect(await prisma.devProject.count()).toBe(0)
  })

  it("creates a project with the template and its public projects", async () => {
    const publicProjectIds = await seedPublicProjects()

    const created = await createDevProject(input({ publicProjectIds }))

    const id = devProjectIdSchema.parse(created.ok && created.value.id)
    expect((await storedProject(id)).details).toBe(DEV_PROJECT_DETAILS_TEMPLATE)
    expect(await linkedIds(id)).toEqual(publicProjectIds.toSorted())
  })

  it("saves a journal written before the creation as sent and reads it as written", async () => {
    const details = DEV_PROJECT_DETAILS_TEMPLATE.replace(
      "# 💬 Ressenti\n",
      "# 💬 Ressenti\n\nPrometteur\n",
    )

    const created = await createDevProject(input({ details }))

    const id = devProjectIdSchema.parse(created.ok && created.value.id)
    expect(await findDevProjectForAdmin(id)).toMatchObject({ details, journal: "written" })
  })

  it("refuses a public project linked to another project", async () => {
    const [publicProjectId] = await seedPublicProjects()
    await linkPublicProject(await seedDevProject(), publicProjectId)

    const created = await createDevProject(input({ publicProjectIds: [publicProjectId] }))

    expect(created).toEqual({ ok: false, error: { code: "public_project_taken" } })
    expect(await prisma.devProject.count()).toBe(1)
  })

  it.each([
    ["P2002", "DevProject_repo_key", "repo_taken"],
    ["P2002", "DevProjectPublicProject_pkey", "public_project_taken"],
    ["P2003", "DevProjectPublicProject_projectId_fkey", "public_project_not_found"],
  ] as const)("maps a concurrent %s on %s to %s", async (prismaCode, index, code) => {
    rejectNextTransactionWrite("devProject", constraintViolation(prismaCode, index))

    const created = await createDevProject(input())

    expect(created).toEqual({ ok: false, error: { code } })
  })
})

describe("updateDevProject", () => {
  it.each([REPO, "Acme/Agent-Veille"])(
    "keeps an unchanged repository without calling agent-os (%s)",
    async (sent) => {
      const id = await seedDevProject({ repo: REPO })

      const updated = await updateDevProject(id, { repo: sent, description: "Nouvelle" })

      expect(updated).toEqual({ ok: true, value: { id } })
      expect((await storedProject(id)).repo).toBe(REPO)
      expect(listRepos).not.toHaveBeenCalled()
    },
  )

  it("refuses a new repository when agent-os is unreachable", async () => {
    vi.mocked(listRepos).mockResolvedValue({ ok: false, error: { code: "unreachable" } })
    const id = await seedDevProject()

    const updated = await updateDevProject(id, { repo: REPO })

    expect(updated).toEqual({ ok: false, error: { code: "repos_unavailable" } })
    expect((await storedProject(id)).repo).toBeNull()
  })

  it("replaces the links and changes the version when nothing else changed", async () => {
    const [first, second] = await seedPublicProjects()
    const id = await seedDevProject()
    await linkPublicProject(id, first)
    const version = await storedRecordVersion(storedProject(id))

    const updated = await updateDevProject(
      id,
      { publicProjectIds: [second] },
      { expectedVersion: version },
    )

    expect(updated).toEqual({ ok: true, value: { id } })
    expect(await linkedIds(id)).toEqual([second])
    expect(await storedRecordVersion(storedProject(id))).not.toBe(version)
  })

  it("keeps the links when the patch leaves them out", async () => {
    const [publicProjectId] = await seedPublicProjects()
    const id = await seedDevProject()
    await linkPublicProject(id, publicProjectId)

    await updateDevProject(id, { name: "Agent renommé" })

    expect(await linkedIds(id)).toEqual([publicProjectId])
  })

  it("refuses a stale version", async () => {
    const id = await seedDevProject()
    const version = await storedRecordVersion(storedProject(id))
    await updateDevProject(id, { name: "Agent renommé" })

    const updated = await updateDevProject(id, { name: "Autre nom" }, { expectedVersion: version })

    expect(updated).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedProject(id)).name).toBe("Agent renommé")
  })

  it("clears the site of a project", async () => {
    const id = await seedDevProject({ siteUrl: "https://veille.example.com" })

    await updateDevProject(id, { siteUrl: null })

    expect((await storedProject(id)).siteUrl).toBeNull()
  })

  it("fills a section of a null journal from the template", async () => {
    const id = await seedDevProject({ details: null })

    await updateDevProject(id, {}, { section: { heading: "💬 Ressenti", content: "Prometteur" } })

    const { details } = await storedProject(id)
    expect(details).toContain("# 🛠️ Technique")
    expect(details).toContain("# 💬 Ressenti\n\nPrometteur")
    expect(details).toContain("# 🎙️ Pitch")
  })
})

describe("a repository belongs to one project", () => {
  const writes = [
    ["create", () => createDevProject(input({ repo: REPO }))],
    ["update", async () => updateDevProject(await seedDevProject(), { repo: REPO })],
  ] as const

  describe.each(writes)("on %s", (_operation, write) => {
    it.each([REPO, "Acme/Agent-Veille"])(
      "refuses a repository another project already has as %s",
      async (stored) => {
        await seedDevProject({ repo: stored })

        const written = await write()

        expect(written).toEqual({ ok: false, error: { code: "repo_taken" } })
        expect(await prisma.devProject.count({ where: { repo: REPO } })).toBe(
          stored === REPO ? 1 : 0,
        )
      },
    )
  })

  // `_` est un joker d'ILIKE, par lequel passe la comparaison sans casse.
  it("accepts a repository that only matches another one as a pattern", async () => {
    vi.mocked(listRepos).mockResolvedValue({
      ok: true,
      value: [{ full_name: "acme/agent_veille", archived: false }],
    })
    await seedDevProject({ repo: REPO })

    const created = await createDevProject(input({ repo: "acme/agent_veille" }))

    expect(created.ok).toBe(true)
  })
})

describe("deleteDevProject", () => {
  it("leaves the public projects and their updatedAt untouched when linking, unlinking and deleting", async () => {
    const publicProjectIds = await seedPublicProjects()
    const before = await publicRows()
    const id = await seedDevProject()

    const linked = await updateDevProject(id, { publicProjectIds })
    const unlinked = await updateDevProject(id, { publicProjectIds: publicProjectIds.slice(1) })
    const deleted = await deleteDevProject(id)

    expect([linked, unlinked, deleted]).toEqual(Array(3).fill({ ok: true, value: { id } }))
    expect(await prisma.devProject.count()).toBe(0)
    expect(await publicRows()).toEqual(before)
  })

  it.each([
    {
      held: "a card, even done",
      seed: (projectId: string) => seedDevCard({ projectId, status: "FAIT" }),
      code: "has_cards",
    },
    {
      held: "an audit",
      seed: (projectId: string) => seedDevAudit({ projectId }),
      code: "has_audits",
    },
    {
      held: "a session",
      seed: (projectId: string) => seedDevSpecSession({ projectId }),
      code: "has_sessions",
    },
  ])("refuses to delete a project that has $held", async ({ seed, code }) => {
    const id = await seedDevProject()
    await seed(id)

    const result = await deleteDevProject(id)

    expect(result).toEqual({ ok: false, error: { code, count: 1 } })
    expect(await storedProject(id)).toBeDefined()
  })
})
