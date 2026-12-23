import { beforeEach, describe, expect, it } from "vitest"

import type { DevProjectId } from "@/lib/ids"
import {
  prisma,
  resetDatabase,
  seedDevCard,
  seedDevCardRun,
  seedDevProject,
  seedDevPullRequest,
  storedCardPullRequest,
} from "@/testing/prisma"
import { pullRequestFact } from "@/testing/pull-requests"

import { deleteDevCard, setDevCardStatus } from "./dev-cards"
import { deleteDevProject } from "./dev-projects"
import { recordPullRequest } from "./pull-requests"

const REPO = "acme/agent-veille"

let projectId: DevProjectId

beforeEach(async () => {
  await resetDatabase(["DevProject"])
  projectId = await seedDevProject({ repo: REPO })
})

const merged = () => pullRequestFact({ state: "MERGED", eventAt: new Date("2027-01-05T12:00:00Z") })
const closed = () => pullRequestFact({ state: "CLOSED", eventAt: new Date("2027-01-05T12:00:00Z") })
const reopened = () => pullRequestFact({ eventAt: new Date("2027-01-05T14:00:00Z") })

const seedCard = (data: Partial<Parameters<typeof seedDevCard>[0]> = {}) =>
  seedDevCard({ projectId, subproject: "alertes/01-schema", status: "EN_REVUE", ...data })

describe("recordPullRequest", () => {
  it("links the cards of the feature whose work is in, not the others", async () => {
    const started = await seedCard({ status: "EN_COURS" })
    const reviewed = await seedCard({ subproject: "alertes/02-envoi" })
    const waiting = await seedCard({ subproject: "alertes/03-resume", status: "BACKLOG" })
    const longer = await seedCard({ subproject: "alertes-email/01-schema" })

    const result = await recordPullRequest(pullRequestFact())

    expect(result).toEqual({ kind: "recorded", cards: 2 })
    expect(await storedCardPullRequest(started)).toEqual({
      status: "EN_REVUE",
      pullRequest: "148 OPEN",
    })
    expect(await storedCardPullRequest(reviewed)).toEqual({
      status: "EN_REVUE",
      pullRequest: "148 OPEN",
    })
    expect(await storedCardPullRequest(waiting)).toEqual({ status: "BACKLOG", pullRequest: null })
    expect(await storedCardPullRequest(longer)).toEqual({ status: "EN_REVUE", pullRequest: null })
  })

  it("moves the linked cards to done at the merge", async () => {
    const ids = [await seedCard(), await seedCard({ subproject: "alertes/02-envoi" })]
    await recordPullRequest(pullRequestFact())

    await recordPullRequest(merged())

    expect(await Promise.all(ids.map(storedCardPullRequest))).toEqual([
      { status: "FAIT", pullRequest: "148 MERGED" },
      { status: "FAIT", pullRequest: "148 MERGED" },
    ])
  })

  it("moves the cards to done at a merge whose opening was lost", async () => {
    const id = await seedCard()

    await recordPullRequest(merged())

    expect(await storedCardPullRequest(id)).toEqual({ status: "FAIT", pullRequest: "148 MERGED" })
  })

  it("leaves the cards where they are when closed without merge", async () => {
    const id = await seedCard()
    await recordPullRequest(pullRequestFact())

    await recordPullRequest(closed())

    expect(await storedCardPullRequest(id)).toEqual({
      status: "EN_REVUE",
      pullRequest: "148 CLOSED",
    })
  })

  it("puts a card back in review when its pull request reopens", async () => {
    const id = await seedCard()
    await recordPullRequest(pullRequestFact())
    await recordPullRequest(closed())
    await setDevCardStatus(id, "EN_COURS")

    await recordPullRequest(reopened())

    expect(await storedCardPullRequest(id)).toEqual({ status: "EN_REVUE", pullRequest: "148 OPEN" })
  })

  it("ignores an event older than the stored state", async () => {
    const id = await seedCard()
    await recordPullRequest(merged())

    const result = await recordPullRequest(pullRequestFact())

    expect(result).toEqual({ kind: "ignored", reason: "outdated" })
    expect(await storedCardPullRequest(id)).toEqual({ status: "FAIT", pullRequest: "148 MERGED" })
  })

  it("changes nothing for the same event received twice", async () => {
    const id = await seedCard()
    await recordPullRequest(pullRequestFact())
    await setDevCardStatus(id, "EN_COURS")

    const result = await recordPullRequest(pullRequestFact())

    expect(result).toEqual({ kind: "ignored", reason: "outdated" })
    expect(await storedCardPullRequest(id)).toEqual({ status: "EN_COURS", pullRequest: "148 OPEN" })
  })

  it("leaves the form version of a card it does not change alone", async () => {
    const id = await seedCard()
    await recordPullRequest(pullRequestFact())
    const before = await prisma.devCard.findUniqueOrThrow({ where: { id } })

    await recordPullRequest(closed())

    expect(await prisma.devCard.findUniqueOrThrow({ where: { id } })).toEqual(before)
  })

  it("matches the repository whatever its case", async () => {
    const id = await seedCard()

    await recordPullRequest(pullRequestFact({ repo: "Acme/Agent-Veille" }))

    expect((await storedCardPullRequest(id)).pullRequest).toBe("148 OPEN")
  })

  it("touches the cards of the right project only", async () => {
    const id = await seedCard()
    const otherId = await seedDevProject({ name: "Tri", repo: "acme/tri" })
    const elsewhere = await seedCard({ projectId: otherId })

    await recordPullRequest(pullRequestFact())

    expect((await storedCardPullRequest(id)).pullRequest).toBe("148 OPEN")
    expect((await storedCardPullRequest(elsewhere)).pullRequest).toBeNull()
  })

  it("writes nothing for a repository without project", async () => {
    await seedCard()

    const result = await recordPullRequest(pullRequestFact({ repo: "acme/inconnu" }))

    expect(result).toEqual({ kind: "ignored", reason: "repo_not_followed" })
    expect(await prisma.devPullRequest.count()).toBe(0)
  })

  it.each([
    ["a branch without card", { branch: "develop" }],
    ["a feature without started card", { branch: "feat/resume" }],
  ])("writes nothing for %s", async (_name, overrides) => {
    await seedCard()

    const result = await recordPullRequest(pullRequestFact(overrides))

    expect(result).toEqual({ kind: "ignored", reason: "no_card" })
    expect(await prisma.devPullRequest.count()).toBe(0)
  })

  it("links the card of a correction by the branch of its run", async () => {
    const branch = "fix/alerte-envoyee-deux-fois"
    const corrected = await seedCard({ subproject: null, sentryIssue: "ACME-WEB-16" })
    await seedDevCardRun({ cardId: corrected, type: "CORRECTION", branch, status: "DONE" })
    const other = await seedCard({ subproject: null, sentryIssue: "ACME-WEB-17" })

    await recordPullRequest(pullRequestFact({ branch }))

    expect((await storedCardPullRequest(corrected)).pullRequest).toBe("148 OPEN")
    expect((await storedCardPullRequest(other)).pullRequest).toBeNull()
  })

  it("links a correction to the card of the last run on its branch only", async () => {
    const branch = "fix/alerte-envoyee-deux-fois"
    const run = { type: "CORRECTION", branch, status: "DONE" } as const
    const former = await seedCard({ subproject: null, sentryIssue: "ACME-WEB-16" })
    await seedDevCardRun({ ...run, cardId: former })
    const latest = await seedCard({ subproject: null, sentryIssue: "ACME-WEB-17" })
    await seedDevCardRun({
      ...run,
      cardId: latest,
      runCreatedAt: new Date("2027-01-05T09:00:00Z"),
    })

    await recordPullRequest(pullRequestFact({ branch, state: "MERGED" }))

    expect(await storedCardPullRequest(former)).toEqual({ status: "EN_REVUE", pullRequest: null })
    expect(await storedCardPullRequest(latest)).toEqual({
      status: "FAIT",
      pullRequest: "148 MERGED",
    })
  })

  it("takes a reopening dated the same second as the closing", async () => {
    const id = await seedCard()
    await recordPullRequest(closed())

    await recordPullRequest(pullRequestFact({ eventAt: closed().eventAt }))

    expect((await storedCardPullRequest(id)).pullRequest).toBe("148 OPEN")
  })

  it("gives a second pull request of a feature to its unfinished cards only", async () => {
    const done = await seedCard()
    await recordPullRequest(merged())
    const next = await seedCard({ subproject: "alertes/02-envoi", status: "EN_COURS" })

    await recordPullRequest(
      pullRequestFact({ number: 160, eventAt: new Date("2027-01-08T10:00:00Z") }),
    )

    expect(await storedCardPullRequest(done)).toEqual({ status: "FAIT", pullRequest: "148 MERGED" })
    expect(await storedCardPullRequest(next)).toEqual({
      status: "EN_REVUE",
      pullRequest: "160 OPEN",
    })
  })

  it("keeps on a card its last pull request when an older one closes", async () => {
    const id = await seedCard()
    await recordPullRequest(pullRequestFact())
    await recordPullRequest(
      pullRequestFact({ number: 160, eventAt: new Date("2027-01-05T11:00:00Z") }),
    )

    await recordPullRequest(closed())

    expect(await storedCardPullRequest(id)).toEqual({ status: "EN_REVUE", pullRequest: "160 OPEN" })
  })

  it("moves to done the cards of an older pull request once the last one is closed", async () => {
    const id = await seedCard()
    await recordPullRequest(pullRequestFact())
    await recordPullRequest(
      pullRequestFact({ number: 160, eventAt: new Date("2027-01-05T11:00:00Z") }),
    )
    await recordPullRequest(
      pullRequestFact({ number: 160, state: "CLOSED", eventAt: new Date("2027-01-05T11:30:00Z") }),
    )

    await recordPullRequest(merged())

    expect(await storedCardPullRequest(id)).toEqual({ status: "FAIT", pullRequest: "148 MERGED" })
  })

  it("follows the new repository of a project and keeps what the former one left", async () => {
    const done = await seedCard()
    const started = await seedCard({ subproject: "envoi/01-schema" })
    await recordPullRequest(pullRequestFact({ number: 3, state: "MERGED" }))
    await recordPullRequest(pullRequestFact({ branch: "feat/envoi" }))
    const repo = "acme/agent-veille-v2"
    await prisma.devProject.update({ where: { id: projectId }, data: { repo } })

    await recordPullRequest(
      pullRequestFact({
        repo,
        number: 3,
        branch: "feat/envoi",
        url: `https://github.com/${repo}/pull/3`,
      }),
    )

    expect(await storedCardPullRequest(done)).toEqual({ status: "FAIT", pullRequest: "3 MERGED" })
    expect(await storedCardPullRequest(started)).toEqual({
      status: "EN_REVUE",
      pullRequest: "3 OPEN",
    })
    expect(await prisma.devPullRequest.count()).toBe(3)
  })

  it("advances a card once under the same event received twice at the same time", async () => {
    const id = await seedCard({ status: "EN_COURS" })

    const results = await Promise.all([
      recordPullRequest(pullRequestFact()),
      recordPullRequest(pullRequestFact()),
    ])

    expect(results.map(({ kind }) => kind).toSorted()).toEqual(["ignored", "recorded"])
    expect(await storedCardPullRequest(id)).toEqual({ status: "EN_REVUE", pullRequest: "148 OPEN" })
  })
})

describe("a stored pull request", () => {
  it("goes with its project when the project is deleted", async () => {
    const id = await seedCard()
    await recordPullRequest(pullRequestFact())
    await deleteDevCard(id)

    const result = await deleteDevProject(projectId)

    expect(result.ok).toBe(true)
    expect(await prisma.devPullRequest.count()).toBe(0)
  })

  it("does not keep the owner from deleting its card", async () => {
    const { id: pullRequestId } = await seedDevPullRequest({ projectId })
    const id = await seedCard({ pullRequestId })

    const result = await deleteDevCard(id)

    expect(result.ok).toBe(true)
  })
})
