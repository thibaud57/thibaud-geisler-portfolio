import { beforeEach, describe, expect, it } from "vitest"

import { devSpecSessionIdSchema, type DevProjectId } from "@/lib/ids"
import {
  prisma,
  resetDatabase,
  seedDevCard,
  seedDevProject,
  seedDevPullRequest,
  seedDevSpecSession,
  seedDevSpecTurn,
} from "@/testing/prisma"

import { findDevSpecSession, findDevSpecSessions } from "./dev-spec-sessions"

const REPO = "acme/agent-veille"
const PR_URL = "https://github.com/acme/agent-veille/pull/148"
const SCHEMA_ON_DEVELOP = `https://github.com/${REPO}/blob/develop/docs/superpowers/specs/alertes/01-schema-design.md`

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
      toReview: 0,
      last: { at: at(4), type: "DOCUMENT", projectName: "Agent de veille" },
    })
  })

  it("counts the open pull requests to review", async () => {
    const projectId = await seedDevProject({ repo: REPO })
    const pullRequest = async (number: number, state: "OPEN" | "MERGED" | "CLOSED") =>
      (await seedDevPullRequest({ projectId, number, state, url: `${PR_URL}${String(number)}` })).id
    const open = await pullRequest(1, "OPEN")
    const sessions = [
      open,
      open,
      await pullRequest(2, "OPEN"),
      await pullRequest(3, "MERGED"),
      await pullRequest(4, "CLOSED"),
    ]
    for (const pullRequestId of sessions) {
      await seedDevSpecSession({ projectId, status: "DONE", pullRequestId })
    }

    const { indicators } = await findDevSpecSessions()

    expect(indicators.toReview).toBe(2)
  })

  it("gives each session its pull request and the number of its cards", async () => {
    const projectId = await seedDevProject({ repo: REPO })
    const { id: pullRequestId } = await seedDevPullRequest({ projectId })
    const specSessionId = await seedDevSpecSession({ projectId, status: "DONE", pullRequestId })
    await seedDevCard({ projectId, specSessionId, subproject: "alertes/01-schema" })
    await seedDevCard({ projectId, specSessionId, subproject: "alertes/02-ecran" })
    // Sa référence effacée, la carte ne porte plus de spec.
    await seedDevCard({ projectId, specSessionId })

    const { sessions } = await findDevSpecSessions()

    expect(sessions).toMatchObject([
      { pullRequest: { number: 148, url: PR_URL, state: "OPEN" }, cardCount: 2 },
    ])
  })

  it("dates a session by its last move at agent-os, not by when the app wrote it", async () => {
    const projectId = await seedDevProject()
    const movedAt = new Date("2026-11-29T10:00:00Z")
    await seedDevSpecSession({ projectId, runUpdatedAt: movedAt })

    const { sessions } = await findDevSpecSessions()

    expect(sessions.map(({ updatedAt }) => updatedAt)).toEqual([movedAt])
  })
})

describe("findDevSpecSession", () => {
  const seedProject = () => seedDevProject({ repo: REPO })

  const seedMerged = async (projectId: DevProjectId) => {
    const { id: pullRequestId } = await seedDevPullRequest({ projectId, state: "MERGED" })
    const specSessionId = await seedDevSpecSession({ projectId, status: "DONE", pullRequestId })
    await seedDevCard({
      projectId,
      specSessionId,
      title: "Schéma des alertes",
      status: "BACKLOG",
      subproject: "alertes/01-schema",
    })
    return specSessionId
  }

  it("gives the session, its sources, its pull request and its cards in sub-project order", async () => {
    const projectId = await seedProject()
    const { id: pullRequestId } = await seedDevPullRequest({ projectId })
    const createdAt = new Date("2027-01-02T09:00:00Z")
    const id = await seedDevSpecSession({
      projectId,
      runId: "run-1",
      status: "DONE",
      instructions: "Découper les alertes par canal.",
      sourceNames: ["cadrage-alertes.pdf"],
      runCreatedAt: createdAt,
      runUpdatedAt: new Date("2027-01-03T09:00:00Z"),
      pullRequestId,
    })
    const screen = await seedDevCard({
      projectId,
      specSessionId: id,
      title: "Écran des alertes",
      subproject: "alertes/02-ecran",
    })
    const schema = await seedDevCard({
      projectId,
      specSessionId: id,
      title: "Schéma des alertes",
      status: "PRET",
      subproject: "alertes/01-schema",
    })
    await seedDevCard({ projectId, subproject: "alertes/03-resume" })
    const numberOf = async (cardId: string) =>
      (await prisma.devCard.findUniqueOrThrow({ where: { id: cardId } })).number

    const session = await findDevSpecSession(id)

    expect(session).toEqual({
      id,
      type: "DECOUPAGE",
      title: "Alertes",
      feature: "Alertes",
      project: { name: "Agent de veille" },
      instructions: "Découper les alertes par canal.",
      sourceNames: ["cadrage-alertes.pdf"],
      status: "DONE",
      abandoned: false,
      createdAt,
      runUpdatedAt: new Date("2027-01-03T09:00:00Z"),
      runId: "run-1",
      retouch: false,
      pullRequest: { number: 148, url: PR_URL, state: "OPEN" },
      cards: [
        {
          id: schema,
          number: await numberOf(schema),
          title: "Schéma des alertes",
          status: "PRET",
          specHref: PR_URL,
        },
        {
          id: screen,
          number: await numberOf(screen),
          title: "Écran des alertes",
          status: "BACKLOG",
          specHref: PR_URL,
        },
      ],
    })
  })

  it("keeps its links once the project has moved to another repository", async () => {
    const projectId = await seedProject()
    const id = await seedMerged(projectId)
    await prisma.devProject.update({
      where: { id: projectId },
      data: { repo: "acme/agent-alertes" },
    })

    const session = await findDevSpecSession(id)

    expect(session?.cards.map(({ specHref }) => specHref)).toEqual([SCHEMA_ON_DEVELOP])
  })

  it("shows a session settled before its end as abandoned and interrupted", async () => {
    const id = await seedDevSpecSession({
      projectId: await seedProject(),
      status: "RUNNING",
      abandonedAt: new Date("2027-01-05T09:00:00Z"),
    })

    const session = await findDevSpecSession(id)

    expect(session).toMatchObject({ abandoned: true, status: "INTERRUPTED" })
  })

  it("says a session is at a retouch once an earlier turn holds", async () => {
    const projectId = await seedProject()
    const retouched = await seedDevSpecSession({ projectId, status: "FAILED" })
    await seedDevSpecTurn({ sessionId: retouched })
    const afterAbandon = await seedDevSpecSession({ projectId, status: "DONE" })
    await seedDevSpecTurn({
      sessionId: afterAbandon,
      abandonedAt: new Date("2027-01-05T09:00:00Z"),
    })

    const sessions = await Promise.all([retouched, afterAbandon].map(findDevSpecSession))

    expect(sessions.map((session) => session?.retouch)).toEqual([true, false])
  })

  it("finds nothing for an unknown session", async () => {
    const session = await findDevSpecSession(devSpecSessionIdSchema.parse("inconnue"))

    expect(session).toBeNull()
  })
})
