import { beforeEach, describe, expect, it } from "vitest"

import { devCardIdSchema, devProjectIdSchema, type DevProjectId } from "@/lib/ids"
import type { DevCardInput } from "@/lib/schemas/dev-card"
import {
  prisma,
  resetDatabase,
  seedDevCard,
  seedDevProject,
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

  it("deletes a card that is ready", async () => {
    const id = await seedDevCard({ projectId, status: "PRET" })

    const result = await deleteUnstartedDevCard(id)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.devCard.count()).toBe(0)
  })
})
