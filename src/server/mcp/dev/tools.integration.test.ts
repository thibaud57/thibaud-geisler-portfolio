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
import {
  prisma,
  resetDatabase,
  seedDevAudit,
  seedDevCard,
  seedDevCardRun,
  seedDevProject,
  seedDevPullRequest,
  seedDevSpecSession,
  seedPublicProjects,
} from "@/testing/prisma"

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

// Une colonne des lignes de `dev_query`, dans leur ordre.
const listed = async (entity: string, column: string, args: Record<string, unknown>) =>
  z
    .object({ rows: z.array(z.looseObject({})) })
    .parse(jsonOf(await call("dev_query", { entity, ...args })))
    .rows.map((row) => row[column])

describe("dev_create", () => {
  it("creates then fetches a project with the template", async () => {
    const siteUrl = "https://veille.example.com"
    const created = await call("dev_create", createArgs({ repo: REPO, siteUrl }))

    const { id } = idSchema.parse(jsonOf(created))
    const fetched = await call("dev_fetch", { entity: "dev-project", id })
    expect(jsonOf(fetched)).toEqual({
      id,
      name: "Agent de veille",
      description: "Veille automatisée pour Acme",
      status: "CONCEPTION",
      repo: REPO,
      siteUrl,
      details: DEV_PROJECT_DETAILS_TEMPLATE,
      publicProjects: [],
    })
  })
})

describe("dev_update", () => {
  // Les outils écrivent sans passer par le schéma du formulaire : ils portent la même règle d'adresse.
  it("refuses a site address that is not public", async () => {
    const id = await seedDevProject()

    const refused = await call(
      "dev_update",
      updateArgs(id, { fields: { siteUrl: "https://10.0.0.1" } }),
    )

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("siteUrl must be a public https address")
  })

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
    const namesOf = (args: Record<string, unknown>) => listed("dev-project", "name", args)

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

const cardArgs = (projectId: string, data: Record<string, unknown> = {}) => ({
  entity: "dev-card",
  data: {
    projectId,
    title: "Notifier les alertes",
    type: "FEATURE",
    priority: "HAUTE",
    ...data,
  },
})

const createdCardSchema = z.object({ id: z.string(), card: z.string() })

const hitsSchema = z.object({ results: z.array(z.object({ id: z.string(), label: z.string() })) })

const listTitles = (filters: Record<string, unknown>) => listed("dev-card", "title", { filters })

describe("dev-card", () => {
  it("creates a card from its project and marks its origin", async () => {
    const projectId = await seedDevProject()

    const created = await call(
      "dev_create",
      cardArgs(projectId, { title: "Notifier\nles alertes" }),
    )

    const { id, card } = createdCardSchema.parse(jsonOf(created))
    const fetched = await call("dev_fetch", { entity: "dev-card", id })
    expect(jsonOf(fetched)).toMatchObject({
      card,
      title: "Notifier les alertes",
      status: "BACKLOG",
      origin: "CLAUDE_CODE",
      project: { id: projectId, name: "Agent de veille" },
    })
  })

  it("finds a card by its number before the titles that contain it", async () => {
    const projectId = await seedDevProject()
    const numbered = await seedDevCard({ projectId, number: 22, title: "Zéro alerte perdue" })
    await seedDevCard({ projectId, number: 30, title: "22 alertes en attente" })

    const found = await call("dev_search", { query: "22" })

    const { results } = hitsSchema.parse(jsonOf(found))
    expect(results.map(({ label }) => label)).toEqual([
      "Zéro alerte perdue",
      "22 alertes en attente",
    ])
    expect(results[0]?.id).toBe(numbered)
    expect(textOf(found)).not.toContain("exact")
  })

  it("lists the open cards of a project by priority", async () => {
    const projectId = await seedDevProject()
    const otherId = await seedDevProject({ name: "Assistant de facturation" })
    await seedDevCard({ projectId, title: "Basse", priority: "BASSE" })
    await seedDevCard({ projectId, title: "Haute", priority: "HAUTE" })
    await seedDevCard({ projectId, title: "Moyenne", priority: "MOYENNE" })
    await seedDevCard({ projectId, title: "Faite", priority: "HAUTE", status: "FAIT" })
    await seedDevCard({ projectId: otherId, title: "Ailleurs" })

    const open = await listTitles({ projectId, open: true })

    expect(open).toEqual(["Haute", "Moyenne", "Basse"])
  })

  it("lists cards of equal priority and date by number", async () => {
    const projectId = await seedDevProject()
    const updatedAt = new Date("2026-01-05T09:00:00Z")
    await seedDevCard({ projectId, number: 30, title: "Trente", updatedAt })
    await seedDevCard({ projectId, number: 22, title: "Vingt-deux", updatedAt })

    const listed = await listTitles({ projectId })

    expect(listed).toEqual(["Vingt-deux", "Trente"])
  })

  it("moves a card on the board with its status alone", async () => {
    const projectId = await seedDevProject()
    const id = await seedDevCard({ projectId, notes: "Notes" })

    await call("dev_update", { entity: "dev-card", id, fields: { status: "PRET" } })

    expect(await prisma.devCard.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "PRET",
      notes: "Notes",
    })
  })

  it("refuses an origin sent by the agent", async () => {
    const projectId = await seedDevProject()

    const refused = await call("dev_create", cardArgs(projectId, { origin: "ADMIN" }))

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("origin")
    expect(await prisma.devCard.count()).toBe(0)
  })

  it("names the card that already carries the sub-project", async () => {
    const projectId = await seedDevProject()
    await seedDevCard({ projectId, number: 22, subproject: "alertes/01-schema" })

    const refused = await call(
      "dev_create",
      cardArgs(projectId, { subproject: "alertes/01-schema" }),
    )

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("C-22")
  })

  it("deletes a card in the backlog and refuses one in review", async () => {
    const projectId = await seedDevProject()
    const open = await seedDevCard({ projectId, title: "Ouverte" })
    const reviewed = await seedDevCard({ projectId, title: "En revue", status: "EN_REVUE" })

    const deleted = await call("dev_delete", deleteArgs("dev-card", open, "Ouverte"))
    const refused = await call("dev_delete", deleteArgs("dev-card", reviewed, "En revue"))

    expect(deleted.isError).toBeFalsy()
    expect(textOf(refused)).toContain("only the owner deletes it")
    expect(await prisma.devCard.findMany({ select: { id: true } })).toEqual([{ id: reviewed }])
  })

  it("returns the last run of a card, null without one", async () => {
    const projectId = await seedDevProject()
    const bare = await seedDevCard({ projectId })
    const run = await seedDevCard({ projectId })
    const { runId } = await seedDevCardRun({ cardId: run, status: "FAILED" })

    const fetched = await Promise.all(
      [bare, run].map((id) => call("dev_fetch", { entity: "dev-card", id })),
    )

    expect(fetched.map(jsonOf)).toMatchObject([
      { run: null },
      { run: { runId, type: "IMPLEMENTATION", status: "FAILED" } },
    ])
  })

  it("returns the pull request of a card, null without one", async () => {
    const projectId = await seedDevProject()
    const { id: pullRequestId, url } = await seedDevPullRequest({ projectId, state: "CLOSED" })
    const bare = await seedDevCard({ projectId })
    const linked = await seedDevCard({ projectId, pullRequestId })

    const fetched = await Promise.all(
      [bare, linked].map((id) => call("dev_fetch", { entity: "dev-card", id })),
    )

    expect(fetched.map(jsonOf)).toMatchObject([
      { pullRequest: null },
      { pullRequest: { number: 148, url, state: "CLOSED" } },
    ])
  })

  it("refuses to delete a card that has a run, whatever its status", async () => {
    const projectId = await seedDevProject()
    const id = await seedDevCard({ projectId, title: "Ouverte" })
    await seedDevCardRun({ cardId: id, status: "DONE" })

    const refused = await call("dev_delete", deleteArgs("dev-card", id, "Ouverte"))

    expect(textOf(refused)).toContain("This card has a run")
    expect(await prisma.devCard.count()).toBe(1)
  })

  it("refuses an agent delete of a card with a pull request", async () => {
    const projectId = await seedDevProject()
    const { id: pullRequestId } = await seedDevPullRequest({ projectId })
    const id = await seedDevCard({ projectId, pullRequestId, title: "Ouverte" })

    const refused = await call("dev_delete", deleteArgs("dev-card", id, "Ouverte"))

    expect(textOf(refused)).toContain("This card has a pull request")
    expect(await prisma.devCard.count()).toBe(1)
  })

  it("says why the sub-project of a card with an open pull request cannot change", async () => {
    const projectId = await seedDevProject()
    const { id: pullRequestId } = await seedDevPullRequest({ projectId })
    const id = await seedDevCard({ projectId, pullRequestId, subproject: "alertes/01-schema" })

    const refused = await call("dev_update", {
      entity: "dev-card",
      id,
      fields: { subproject: "alertes/02-envoi" },
    })

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("pull request of this card is open")
  })

  it("says why the sub-project of a card with a run cannot change", async () => {
    const projectId = await seedDevProject()
    const id = await seedDevCard({ projectId, subproject: "alertes/01-schema" })
    await seedDevCardRun({ cardId: id })

    const refused = await call("dev_update", {
      entity: "dev-card",
      id,
      fields: { subproject: "alertes/02-envoi" },
    })

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("neither done nor abandoned")
  })

  it("refuses to delete a project that has cards, with their count", async () => {
    const projectId = await seedDevProject()
    await seedDevCard({ projectId, status: "FAIT" })

    const refused = await call(
      "dev_delete",
      deleteArgs("dev-project", projectId, "Agent de veille"),
    )

    expect(textOf(refused)).toContain("This project has 1 card")
    expect(await prisma.devProject.count()).toBe(1)
  })

  it("refuses to delete a project that has spec sessions, with their count", async () => {
    const projectId = await seedDevProject()
    await seedDevSpecSession({ projectId })

    const refused = await call(
      "dev_delete",
      deleteArgs("dev-project", projectId, "Agent de veille"),
    )

    expect(textOf(refused)).toContain(
      "This project has 1 spec session, so it cannot be deleted. Set its status to ARCHIVE with dev_update instead.",
    )
    expect(await prisma.devProject.count()).toBe(1)
  })

  it("refuses to delete a project that has audits, with their count", async () => {
    const projectId = await seedDevProject()
    await seedDevAudit({ projectId })
    await seedDevAudit({ projectId })

    const refused = await call(
      "dev_delete",
      deleteArgs("dev-project", projectId, "Agent de veille"),
    )

    expect(textOf(refused)).toContain("This project has 2 audits")
    expect(await prisma.devProject.count()).toBe(1)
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
