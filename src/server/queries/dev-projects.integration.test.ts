import { beforeEach, describe, expect, it, vi } from "vitest"

import type { DevProjectId } from "@/lib/ids"
import { listRepos } from "@/server/agent-os/client"
import { installedRepos } from "@/testing/agent-os-fixtures"
import {
  januaryMorning,
  linkPublicProject,
  projectIdOf,
  resetDatabase,
  seedCompany,
  seedDevCard,
  seedDevCardRun,
  seedDevFinding,
  seedDevProject,
  seedDevSpecSession,
  seedDoneDevAudit,
  seedProject,
} from "@/testing/prisma"

import { findProjectActivity, findPublicProjectOptions, findRepoOptions } from "./dev-projects"

vi.mock("@/server/agent-os/client", () => ({ listRepos: vi.fn() }))

const OWN = "acme/agent-veille"
const FREE = "acme/site-vitrine"

const listApp = (...names: string[]) =>
  vi.mocked(listRepos).mockResolvedValue(installedRepos(...names))

beforeEach(() => resetDatabase(["Company", "DevProject", "Project"]))

describe("findRepoOptions", () => {
  it("leaves out a repository another project has, whatever its case", async () => {
    await seedDevProject({ repo: "Acme/Agent-Veille" })
    listApp(OWN, FREE)

    const options = await findRepoOptions(null)

    expect(options).toEqual({ status: "available", repos: [{ value: FREE, archived: false }] })
  })

  it.each([
    ["listed by the App", [OWN, FREE]],
    ["listed in another case", ["Acme/Agent-Veille", FREE]],
    ["removed from the App", [FREE]],
  ])("keeps the current repository under its stored name when %s", async (_case, listed) => {
    await seedDevProject({ repo: OWN })
    listApp(...listed)

    const options = await findRepoOptions(OWN)

    expect(options).toEqual({
      status: "available",
      repos: [
        { value: OWN, archived: false },
        { value: FREE, archived: false },
      ],
    })
  })

  it("is unavailable when agent-os does not answer", async () => {
    vi.mocked(listRepos).mockResolvedValue({ ok: false, error: { code: "unreachable" } })

    const options = await findRepoOptions(OWN)

    expect(options).toEqual({ status: "unavailable" })
  })
})

describe("findPublicProjectOptions", () => {
  async function seedLinkedProjects() {
    const company = await seedCompany()
    const seedOne = async (slug: string, type: "CLIENT" | "PERSONAL", holder?: DevProjectId) => {
      const project = await seedProject(company.id, { slug, titleFr: slug, type })
      if (holder) await linkPublicProject(holder, projectIdOf(project))
    }
    const own = await seedDevProject()
    const other = await seedDevProject({ name: "Autre projet" })
    await seedOne("free-personal", "PERSONAL")
    await seedOne("free-client", "CLIENT")
    await seedOne("own-turned-client", "CLIENT", own)
    await seedOne("own-personal", "PERSONAL", own)
    await seedOne("other-personal", "PERSONAL", other)
    return own
  }

  it.each([
    ["creation", false, ["free-personal"]],
    ["update", true, ["free-personal", "own-personal", "own-turned-client"]],
  ])("offers the attachable public projects on %s", async (_case, existing, expected) => {
    const own = await seedLinkedProjects()

    const options = await findPublicProjectOptions(existing ? own : null)

    expect(options.map(({ label }) => label)).toEqual(expected)
  })
})

describe("findProjectActivity", () => {
  it("sums up the cards, runs, audits and sessions of its project alone", async () => {
    const projectId = await seedDevProject({ repo: OWN })
    const otherId = await seedDevProject({ name: "Site vitrine", repo: FREE })
    const cardId = await seedDevCard({ projectId, status: "EN_COURS" })
    await seedDevCardRun({ cardId, status: "WAITING" })
    await seedDevCard({ projectId: otherId })
    const auditId = await seedDoneDevAudit({ projectId, runCreatedAt: januaryMorning(5) })
    await seedDevFinding({ auditId })
    await seedDevFinding({ auditId, position: 1, state: "ACCEPTE" })
    const otherAuditId = await seedDoneDevAudit({
      projectId: otherId,
      runCreatedAt: januaryMorning(8),
    })
    await seedDevFinding({ auditId: otherAuditId })
    await seedDevSpecSession({ projectId })
    await seedDevSpecSession({ projectId: otherId })

    const activity = await findProjectActivity(projectId)

    expect(activity).toMatchObject({
      cards: [{ id: cardId, run: { status: "WAITING" } }],
      lastAudit: { at: januaryMorning(5), status: "DONE" },
      openFindings: 1,
      auditCount: 1,
      sessionCount: 1,
    })
    expect(activity.cards).toHaveLength(1)
  })
})
