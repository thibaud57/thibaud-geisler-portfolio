import { beforeEach, describe, expect, it } from "vitest"

import { resetDatabase, seedDevProject, seedDevSpecSession } from "@/testing/prisma"

import { findDevSpecSessions } from "./dev-spec-sessions"

beforeEach(async () => {
  await resetDatabase(["DevProject"])
})

describe("findDevSpecSessions", () => {
  it("counts the sessions to answer and those at work, a settled one being interrupted", async () => {
    const projectId = await seedDevProject()
    const at = (day: number) => new Date(Date.UTC(2027, 0, day))
    await seedDevSpecSession({ projectId, status: "WAITING", runCreatedAt: at(1) })
    await seedDevSpecSession({ projectId, status: "QUEUED", runCreatedAt: at(2) })
    await seedDevSpecSession({
      projectId,
      status: "RUNNING",
      abandonedAt: at(5),
      runCreatedAt: at(3),
    })
    await seedDevSpecSession({
      projectId,
      type: "DOCUMENT",
      document: "DESIGN",
      status: "DONE",
      runCreatedAt: at(4),
    })

    const { sessions, indicators } = await findDevSpecSessions()

    expect(sessions.map(({ title, status }) => [title, status])).toEqual([
      ["DESIGN.md", "DONE"],
      ["Alertes", "INTERRUPTED"],
      ["Alertes", "QUEUED"],
      ["Alertes", "WAITING"],
    ])
    expect(indicators).toEqual({
      waiting: 1,
      running: 1,
      last: { at: at(4), type: "DOCUMENT", projectName: "Agent de veille" },
    })
  })

  it("dates a session by its last move at agent-os, not by when the app wrote it", async () => {
    const projectId = await seedDevProject()
    const movedAt = new Date("2026-11-29T10:00:00Z")
    await seedDevSpecSession({ projectId, runUpdatedAt: movedAt })

    const { sessions } = await findDevSpecSessions()

    expect(sessions.map(({ updatedAt }) => updatedAt)).toEqual([movedAt])
  })
})
