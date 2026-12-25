import { beforeEach, describe, expect, it } from "vitest"

import { devCardIdSchema, devProjectIdSchema, type DevProjectId } from "@/lib/ids"
import type { DevCardInput } from "@/lib/schemas/dev-card"
import {
  prisma,
  resetDatabase,
  seedDevCard,
  seedDevProject,
  seedDevPullRequest,
  seedDevSpecSession,
  storedRecordVersion,
} from "@/testing/prisma"

import {
  createDevCard,
  deleteDevCard,
  deleteUnstartedDevCard,
  setDevCardStatus,
  updateDevCard,
} from "./dev-cards"
import { deleteDevProject } from "./dev-projects"

let projectId: DevProjectId
let otherProjectId: DevProjectId

beforeEach(async () => {
  await resetDatabase(["DevProject"])
  projectId = await seedDevProject()
  otherProjectId = await seedDevProject({ name: "Assistant de facturation" })
})

function input(overrides: Partial<DevCardInput> = {}): DevCardInput {
  return {
    projectId,
    title: "Notifier les alertes",
    type: "FEATURE",
    priority: "HAUTE",
    status: "BACKLOG",
    subproject: null,
    sentryIssue: null,
    notes: null,
    ...overrides,
  }
}

async function created(overrides: Partial<DevCardInput> = {}) {
  const result = await createDevCard(input(overrides), "ADMIN")
  if (!result.ok) throw new Error(result.error.code)
  return result.value
}

const storedCard = (id: string) => prisma.devCard.findUniqueOrThrow({ where: { id } })

describe("createDevCard", () => {
  it("creates a card in the backlog with its own number", async () => {
    const first = await created()

    const second = await created()

    expect(second.number).toBe(first.number + 1)
    expect(await storedCard(second.id)).toMatchObject({ status: "BACKLOG", origin: "ADMIN" })
  })

  it("never reuses the number of a deleted card", async () => {
    const first = await created()
    await deleteDevCard(first.id)

    const second = await created()

    expect(second.number).toBeGreaterThan(first.number)
  })

  it("refuses an unknown project", async () => {
    const unknown = devProjectIdSchema.parse("unknown")

    const result = await createDevCard(input({ projectId: unknown }), "ADMIN")

    expect(result).toEqual({ ok: false, error: { code: "project_not_found" } })
  })

  it("refuses a sub-project already carried in the project and names its card", async () => {
    const first = await created({ subproject: "alertes/01-schema" })

    const result = await createDevCard(input({ subproject: "alertes/01-schema" }), "ADMIN")

    expect(result).toEqual({
      ok: false,
      error: { code: "subproject_taken", number: first.number },
    })
  })

  it("accepts the same sub-project in another project", async () => {
    await created({ subproject: "alertes/01-schema" })

    const result = await createDevCard(
      input({ projectId: otherProjectId, subproject: "alertes/01-schema" }),
      "ADMIN",
    )

    expect(result.ok).toBe(true)
  })

  it("names the first card when two creations race on a sub-project", async () => {
    const card = input({ subproject: "alertes/01-schema" })

    const results = await Promise.all([createDevCard(card, "ADMIN"), createDevCard(card, "ADMIN")])

    const winner = results.find((result) => result.ok)
    expect(results.find((result) => !result.ok)).toEqual({
      ok: false,
      error: { code: "subproject_taken", number: winner?.ok && winner.value.number },
    })
  })
})

describe("a card created while its project is deleted", () => {
  it("lets one of the two fail cleanly", async () => {
    const [card, deletion] = await Promise.all([
      createDevCard(input(), "ADMIN"),
      deleteDevProject(projectId),
    ])

    expect([card.ok, deletion.ok].filter(Boolean)).toHaveLength(1)
    expect([card, deletion].find((result) => !result.ok)).toMatchObject({
      error: { code: card.ok ? "has_cards" : "project_not_found" },
    })
  })
})

describe("updateDevCard", () => {
  it("refuses to move a card to a project that carries its sub-project", async () => {
    const moved = await created({ subproject: "alertes/01-schema" })
    const taken = await created({ projectId: otherProjectId, subproject: "alertes/01-schema" })

    const result = await updateDevCard(moved.id, { projectId: otherProjectId })

    expect(result).toEqual({
      ok: false,
      error: { code: "subproject_taken", number: taken.number },
    })
    expect((await storedCard(moved.id)).projectId).toBe(projectId)
  })

  it("keeps its own sub-project when another field changes with it", async () => {
    const card = await created({ subproject: "alertes/01-schema" })

    const result = await updateDevCard(card.id, {
      subproject: "alertes/01-schema",
      priority: "BASSE",
    })

    expect(result.ok).toBe(true)
  })

  it("refuses a stale version", async () => {
    const id = await seedDevCard({ projectId })
    const version = await storedRecordVersion(storedCard(id))
    await updateDevCard(id, { title: "Notifier les alertes par e-mail" })

    const result = await updateDevCard(id, { priority: "BASSE" }, version)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
  })
})

describe("a card whose pull request is open", () => {
  const seedLinked = async (state: "OPEN" | "MERGED" | "CLOSED") => {
    const { id: pullRequestId } = await seedDevPullRequest({ projectId, state })
    return seedDevCard({
      projectId,
      pullRequestId,
      subproject: "alertes/01-schema",
      status: "EN_REVUE",
    })
  }

  it("refuses to change the project of a card whose pull request is open", async () => {
    const id = await seedLinked("OPEN")

    const result = await updateDevCard(id, { projectId: otherProjectId })

    expect(result).toEqual({ ok: false, error: { code: "open_pull_request" } })
    expect((await storedCard(id)).projectId).toBe(projectId)
  })

  it("refuses to change the reference of a card whose pull request is open", async () => {
    const id = await seedLinked("OPEN")

    const result = await updateDevCard(id, { subproject: "alertes/02-envoi" })

    expect(result).toEqual({ ok: false, error: { code: "open_pull_request" } })
    expect((await storedCard(id)).subproject).toBe("alertes/01-schema")
  })

  it.each(["MERGED", "CLOSED"] as const)(
    "changes the reference once its pull request is %s",
    async (state) => {
      const id = await seedLinked(state)

      const result = await updateDevCard(id, { subproject: "alertes/02-envoi" })

      expect(result.ok).toBe(true)
    },
  )

  it.each([
    ["another reference", () => ({ subproject: "resume/01-schema" })],
    ["another project", () => ({ projectId: otherProjectId })],
  ])("leaves its closed pull request behind with %s", async (_name, patch) => {
    const id = await seedLinked("CLOSED")

    await updateDevCard(id, patch())

    expect((await storedCard(id)).pullRequestId).toBeNull()
  })

  it("keeps its pull request with another field", async () => {
    const id = await seedLinked("CLOSED")

    await updateDevCard(id, { priority: "BASSE", subproject: "alertes/01-schema" })

    expect((await storedCard(id)).pullRequestId).not.toBeNull()
  })

  it("accepts another field", async () => {
    const id = await seedLinked("OPEN")

    const result = await updateDevCard(id, { priority: "BASSE" })

    expect(result.ok).toBe(true)
  })
})

describe("a card whose spec a session wrote", () => {
  const seedWritten = async () => {
    const specSessionId = await seedDevSpecSession({ projectId, status: "DONE" })
    const id = await seedDevCard({ projectId, specSessionId, subproject: "alertes/01-schema" })
    return { id, specSessionId }
  }

  it.each([
    ["another project", () => ({ projectId: otherProjectId })],
    ["another reference", () => ({ subproject: "resume/01-schema" })],
    ["no reference", () => ({ subproject: null })],
  ])("forgets the session once it takes %s", async (_case, patch) => {
    const { id } = await seedWritten()

    await updateDevCard(id, patch())

    expect((await storedCard(id)).specSessionId).toBeNull()
  })

  it("keeps the session on a new Sentry issue or an unchanged placement", async () => {
    const { id, specSessionId } = await seedWritten()

    await updateDevCard(id, {
      projectId,
      subproject: "alertes/01-schema",
      sentryIssue: "ALERTES-12",
    })

    expect((await storedCard(id)).specSessionId).toBe(specSessionId)
  })
})

describe("setDevCardStatus", () => {
  it("changes the status alone", async () => {
    const id = await seedDevCard({ projectId, subproject: "alertes/01-schema", notes: "Notes" })

    await setDevCardStatus(id, "PRET")

    expect(await storedCard(id)).toMatchObject({
      status: "PRET",
      priority: "MOYENNE",
      subproject: "alertes/01-schema",
      notes: "Notes",
    })
  })

  it("reports an unknown card", async () => {
    const result = await setDevCardStatus(devCardIdSchema.parse("unknown"), "PRET")

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteUnstartedDevCard", () => {
  it("keeps a card started since it was read", async () => {
    const id = await seedDevCard({ projectId, status: "EN_COURS" })

    const result = await deleteUnstartedDevCard(id)

    expect(result).toEqual({ ok: false, error: { code: "started", status: "EN_COURS" } })
    expect(await storedCard(id)).toBeDefined()
  })

  it("keeps a card that received a pull request since it was read", async () => {
    const { id: pullRequestId } = await seedDevPullRequest({ projectId, state: "CLOSED" })
    const id = await seedDevCard({ projectId, pullRequestId, status: "PRET" })

    const result = await deleteUnstartedDevCard(id)

    expect(result).toEqual({ ok: false, error: { code: "has_pull_request" } })
    expect(await storedCard(id)).toBeDefined()
  })

  it("deletes a card that is ready", async () => {
    const id = await seedDevCard({ projectId, status: "PRET" })

    const result = await deleteUnstartedDevCard(id)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.devCard.count()).toBe(0)
  })
})
