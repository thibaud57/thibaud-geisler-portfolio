import { beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

const { childLog } = vi.hoisted(() => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  // Même espion à chaque niveau : mcpLoggerFor enchaîne .child({ domain, keyId }) sur le logger de la requête
  log.child.mockReturnValue(log)
  return { childLog: log }
})
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => childLog) } }))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock("@/server/agent-os/client", () => ({ listRepos: vi.fn() }))

import { DEV_PROJECT_DETAILS_TEMPLATE } from "@/lib/dev/details-template"
import { listRepos } from "@/server/agent-os/client"
import { installedRepos } from "@/testing/agent-os-fixtures"
import { deleteArgs, jsonOf, setupMcpSession, textOf } from "@/testing/mcp"
import { prisma, resetDatabase, seedDevProject, seedPublicProjects } from "@/testing/prisma"

const REPO = "acme/agent-veille"

const { call, client } = setupMcpSession("dev")

beforeEach(async () => {
  await resetDatabase(["Company", "DevProject", "Project"])
  vi.mocked(listRepos).mockResolvedValue(installedRepos(REPO))
})

const idSchema = z.object({ id: z.string() })

const recordSchema = z.object({
  details: z.string(),
  publicProjects: z.array(z.object({ id: z.string() })),
})

const createArgs = (data: Record<string, unknown> = {}) => ({
  entity: "dev-project",
  data: { name: "Agent de veille", description: "Veille automatisée pour Acme", ...data },
})

const updateArgs = (id: string, rest: Record<string, unknown>) => ({
  entity: "dev-project",
  id,
  ...rest,
})

const fetchRecord = async (id: string) =>
  recordSchema.parse(jsonOf(await call("dev_fetch", { entity: "dev-project", id })))

describe("dev_create", () => {
  it("creates then fetches a project with the template", async () => {
    const created = await call("dev_create", createArgs({ repo: REPO }))

    const { id } = idSchema.parse(jsonOf(created))
    const fetched = await call("dev_fetch", { entity: "dev-project", id })
    expect(jsonOf(fetched)).toEqual({
      id,
      name: "Agent de veille",
      description: "Veille automatisée pour Acme",
      status: "CONCEPTION",
      repo: REPO,
      details: DEV_PROJECT_DETAILS_TEMPLATE,
      publicProjects: [],
    })
  })
})

describe("dev_update", () => {
  it("fills one section and keeps the others", async () => {
    const id = await seedDevProject()

    const updated = await call(
      "dev_update",
      updateArgs(id, { detailsSection: { heading: "Ressenti", content: "Plaisant à écrire." } }),
    )

    expect(updated.isError).toBeFalsy()
    expect((await fetchRecord(id)).details).toBe(
      "# 🛠️ Technique\n\n# 💬 Ressenti\n\nPlaisant à écrire.\n\n# 🎙️ Pitch\n",
    )
  })

  it("replaces the public projects with the list sent", async () => {
    const [first, second] = await seedPublicProjects()
    const id = await seedDevProject({ publicProjects: { create: { projectId: first } } })

    await call("dev_update", updateArgs(id, { fields: { publicProjectIds: [second] } }))

    expect((await fetchRecord(id)).publicProjects.map((link) => link.id)).toEqual([second])
  })

  it("names the other project's repository conflict", async () => {
    await seedDevProject({ repo: REPO })
    const id = await seedDevProject({ name: "Agent de tri" })

    const refused = await call("dev_update", updateArgs(id, { fields: { repo: REPO } }))

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("Another development project already follows")
  })
})

describe("dev_query", () => {
  it("lists projects in the order of the admin, filtered by status", async () => {
    await seedDevProject({ name: "Archive", status: "ARCHIVE" })
    await seedDevProject({ name: "Beta", status: "CONCEPTION" })
    await seedDevProject({ name: "Zeta", status: "ACTIF" })
    await seedDevProject({ name: "Alpha", status: "CONCEPTION" })
    const namesOf = async (args: Record<string, unknown>) =>
      z
        .object({ rows: z.array(z.object({ name: z.string() })) })
        .parse(jsonOf(await call("dev_query", { entity: "dev-project", ...args })))
        .rows.map(({ name }) => name)

    const all = await namesOf({})
    const designed = await namesOf({ filters: { status: "CONCEPTION" } })

    expect(all).toEqual(["Zeta", "Alpha", "Beta", "Archive"])
    expect(designed).toEqual(["Alpha", "Beta"])
  })
})

describe("dev_delete", () => {
  it("refuses to delete a project whose journal is written, deletes one at the template", async () => {
    const written = await seedDevProject({ details: "# 💬 Ressenti\n\nPlaisant à écrire.\n" })
    const blank = await seedDevProject({ name: "Agent de tri" })

    const refused = await call("dev_delete", deleteArgs("dev-project", written, "Agent de veille"))
    const deleted = await call("dev_delete", deleteArgs("dev-project", blank, "Agent de tri"))

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("only the owner deletes it")
    expect(deleted.isError).toBeFalsy()
    expect(await prisma.devProject.findMany({ select: { id: true } })).toEqual([{ id: written }])
  })
})

describe("tools list", () => {
  // Contrat vu par l'agent : un écart de ce fichier est un changement visible, à relire avant de le valider.
  it("matches the tools list snapshot, without upload", async () => {
    const { tools } = await client().listTools()

    expect(tools.map(({ name }) => name).sort()).toEqual([
      "dev_create",
      "dev_delete",
      "dev_fetch",
      "dev_query",
      "dev_search",
      "dev_update",
    ])
    const contract = tools.map(({ name, title, description, inputSchema, annotations }) => ({
      name,
      title,
      description,
      inputSchema,
      annotations,
    }))
    await expect(JSON.stringify(contract, null, 2) + "\n").toMatchFileSnapshot(
      "./tools-list.snapshot.json",
    )
  })
})
