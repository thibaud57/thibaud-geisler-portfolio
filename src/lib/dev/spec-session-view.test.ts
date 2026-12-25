import { describe, expect, it } from "vitest"

import type { RunStatus } from "@/generated/agent-os"
import type { DevRunStatus } from "@/generated/prisma/client"
import { devCardIdSchema } from "@/lib/ids"

import type { RunTask } from "./run-progress"
import {
  isSessionRestarted,
  sessionActionsOf,
  sessionInputOf,
  sessionProgressCardOf,
  sessionResultLines,
  sessionSubtitleOf,
} from "./spec-session-view"

const PR_URL = "https://github.com/acme/agent-veille/pull/191"
const SPEC_URL = "https://github.com/acme/agent-veille/blob/develop/docs/superpowers/specs/a.md"

const task = (state: RunTask["state"]): RunTask => ({ label: "Rédiger", state, durationMs: null })

const card = (number: number, status: "BACKLOG" | "PRET" = "BACKLOG") => ({
  id: devCardIdSchema.parse(`card-${String(number)}`),
  number,
  title: "Schéma des alertes",
  status,
  specHref: SPEC_URL,
})

const pullRequest = (state: "OPEN" | "MERGED" | "CLOSED" = "OPEN") => ({
  number: 191,
  url: PR_URL,
  state,
})

describe("sessionSubtitleOf", () => {
  const session = { feature: "Alertes", project: { name: "Agent de veille" } }

  it("names the type, the project and the feature", () => {
    const subtitle = sessionSubtitleOf({ ...session, type: "DOCUMENT" })

    expect(subtitle).toBe("Document · Agent de veille · Alertes")
  })

  it("leaves out the feature of a breakdown, already its title", () => {
    const subtitle = sessionSubtitleOf({ ...session, type: "DECOUPAGE" })

    expect(subtitle).toBe("Découpage · Agent de veille")
  })
})

describe("sessionActionsOf", () => {
  it.each(["QUEUED", "RUNNING", "WAITING"] as const)("offers to stop a %s session", (status) => {
    const actions = sessionActionsOf({ status, abandoned: false })

    expect(actions).toEqual(["stop"])
  })

  it.each(["FAILED", "INTERRUPTED"] as const)(
    "offers to abandon then retry a %s session",
    (status) => {
      const actions = sessionActionsOf({ status, abandoned: false })

      expect(actions).toEqual(["abandon", "retry"])
    },
  )

  it.each([
    { status: "DONE" as const, abandoned: false },
    { status: "INTERRUPTED" as const, abandoned: true },
  ])("offers nothing on a finished or abandoned session: $status", (session) => {
    const actions = sessionActionsOf(session)

    expect(actions).toEqual([])
  })
})

describe("sessionProgressCardOf", () => {
  it.each([
    ["done", "1 sur 2 · terminée"],
    ["waiting", "1 sur 2 · une question vous attend"],
    ["queued", "1 sur 2 · en file"],
    ["interrupted", "1 sur 2 · arrêtée"],
    ["failed", "1 sur 2 · en échec"],
    ["running", "1 sur 2 · en cours"],
  ] as const)("counts the tasks done and says the session is %s", (status, description) => {
    const card = sessionProgressCardOf([task("done"), task("pending")], status, false)

    expect(card).toEqual({ kind: "shown", description })
  })

  it.each(["queued", "running", "waiting"] as const)(
    "announces the list of a %s session before its first task",
    (status) => {
      const card = sessionProgressCardOf([], status, true)

      expect(card).toEqual({
        kind: "shown",
        description: "La liste arrive avec la première étape.",
      })
    },
  )

  it.each(["running", "done"] as const)(
    "says nothing of a %s session until its thread is read",
    (status) => {
      const card = sessionProgressCardOf([], status, false)

      expect(card).toEqual({ kind: "shown", description: null })
    },
  )

  it.each(["done", "failed", "interrupted"] as const)(
    "has no card on a %s session without any task",
    (status) => {
      const card = sessionProgressCardOf([], status, true)

      expect(card).toEqual({ kind: "hidden" })
    },
  )
})

describe("sessionResultLines", () => {
  const finished = {
    type: "DECOUPAGE" as const,
    status: "DONE" as const,
    abandoned: false,
    pullRequest: pullRequest(),
    cards: [card(21), card(22)],
  }

  it("gives the pull request, a line per card and their count in the column they share", () => {
    const lines = sessionResultLines(finished)

    expect(lines).toEqual([
      { kind: "pull_request", label: "PR #191 ouverte", url: PR_URL },
      {
        kind: "card",
        id: "card-21",
        title: "Schéma des alertes",
        detail: "C-21 · Backlog",
        specHref: SPEC_URL,
      },
      {
        kind: "card",
        id: "card-22",
        title: "Schéma des alertes",
        detail: "C-22 · Backlog",
        specHref: SPEC_URL,
      },
      { kind: "card_count", label: "2 cartes en Backlog" },
    ])
  })

  it("counts cards of different columns without naming one", () => {
    const lines = sessionResultLines({ ...finished, cards: [card(21), card(22, "PRET")] })

    expect(lines.at(-1)).toEqual({ kind: "card_count", label: "2 cartes" })
  })

  it.each([
    ["MERGED", "PR #191 mergée"],
    ["CLOSED", "PR #191 fermée"],
  ] as const)("says what became of a %s pull request", (state, label) => {
    const lines = sessionResultLines({ ...finished, pullRequest: pullRequest(state), cards: [] })

    expect(lines).toEqual([{ kind: "pull_request", label, url: PR_URL }])
  })

  it("has nothing to review when a finished session wrote nothing", () => {
    const lines = sessionResultLines({ ...finished, pullRequest: null, cards: [] })

    expect(lines).toEqual([{ kind: "nothing" }])
  })

  it("waits for the pull request and the cards before the end", () => {
    const lines = sessionResultLines({
      ...finished,
      status: "RUNNING",
      pullRequest: null,
      cards: [],
    })

    expect(lines).toEqual([
      { kind: "pending", label: "Pull request" },
      { kind: "pending", label: "Cartes" },
    ])
  })

  it("never speaks of cards for a document", () => {
    const lines = sessionResultLines({
      type: "DOCUMENT",
      status: "FAILED",
      abandoned: false,
      pullRequest: null,
      cards: [],
    })

    expect(lines).toEqual([{ kind: "pending", label: "Pull request" }])
  })

  it.each(["FAILED", "INTERRUPTED"] as const)(
    "waits for nothing more from a session abandoned as %s",
    (status) => {
      const lines = sessionResultLines({
        ...finished,
        status,
        abandoned: true,
        pullRequest: null,
        cards: [],
      })

      expect(lines).toEqual([{ kind: "nothing" }])
    },
  )

  it("keeps what an abandoned session had already written", () => {
    const lines = sessionResultLines({ ...finished, abandoned: true, cards: [card(21)] })

    expect(lines.map(({ kind }) => kind)).toEqual(["pull_request", "card", "card_count"])
  })

  it("keeps what is already written while a retouch is at work", () => {
    const lines = sessionResultLines({ ...finished, status: "RUNNING", cards: [card(21)] })

    expect(lines.map(({ kind }) => kind)).toEqual(["pull_request", "card", "card_count"])
  })
})

describe("sessionInputOf", () => {
  const session = {
    abandoned: false,
    pullRequest: null,
    relaunchOnly: false,
    pending: "none" as const,
  }

  it.each([{ kind: "answer" as const, question: "Quel canal ?" }, { kind: "restart" as const }])(
    "asks for an answer or a precision on a $kind",
    (mode) => {
      const input = sessionInputOf(mode, session)

      expect(input).toEqual({ kind: "open", placeholder: "Répondre ou préciser…" })
    },
  )

  it("asks for a retouch on a finished session with an open pull request", () => {
    const input = sessionInputOf({ kind: "follow-up" }, { ...session, pullRequest: pullRequest() })

    expect(input).toEqual({ kind: "open", placeholder: "Demander une retouche…" })
  })

  it("holds the sending while the session works", () => {
    const input = sessionInputOf({ kind: "hold" }, session)

    expect(input).toMatchObject({ kind: "open", hold: "La session travaille." })
  })

  it.each([
    ["questionnaire", "Répondez par le questionnaire."],
    ["approval", "Autorisez ou refusez l'outil ci-dessus."],
  ] as const)("holds the sending and points to the card of a %s", (pending, hold) => {
    const input = sessionInputOf({ kind: "hold" }, { ...session, pending })

    expect(input).toMatchObject({ kind: "open", hold })
  })

  it.each(["MERGED", "CLOSED"] as const)("closes once the pull request is %s", (state) => {
    const input = sessionInputOf(
      { kind: "follow-up" },
      { ...session, pullRequest: pullRequest(state) },
    )

    expect(input).toEqual({
      kind: "closed",
      reason: "La pull request est close : lancez une nouvelle session.",
    })
  })

  it("still says the session works while a merged pull request gets a retouch", () => {
    const input = sessionInputOf(
      { kind: "hold" },
      { ...session, pullRequest: pullRequest("MERGED") },
    )

    expect(input).toMatchObject({ kind: "open", hold: "La session travaille." })
  })

  it("still takes the answer a retouch waits for once its pull request is merged", () => {
    const input = sessionInputOf(
      { kind: "answer", question: "Quel canal ?" },
      { ...session, pullRequest: pullRequest("MERGED"), pending: "question" },
    )

    expect(input).toEqual({ kind: "open", placeholder: "Répondre ou préciser…" })
  })

  it("closes a stopped session that only retries", () => {
    const input = sessionInputOf({ kind: "restart" }, { ...session, relaunchOnly: true })

    expect(input).toEqual({ kind: "closed", reason: "Relancez la session pour la reprendre." })
  })

  it("opens again once a session that only retried is back at work", () => {
    const input = sessionInputOf({ kind: "hold" }, { ...session, relaunchOnly: true })

    expect(input).toMatchObject({ kind: "open" })
  })

  it.each([
    { mode: { kind: "none" as const }, abandoned: false },
    { mode: { kind: "restart" as const }, abandoned: true },
  ])("has no field when abandoned or unread: $abandoned", ({ mode, abandoned }) => {
    const input = sessionInputOf(mode, { ...session, abandoned })

    expect(input).toEqual({ kind: "none" })
  })
})

describe("isSessionRestarted", () => {
  const at = (minute: number) => new Date(Date.UTC(2027, 0, 4, 9, minute))
  const snapshot = (status: DevRunStatus, minute: number, runId = "run-2") => ({
    runId,
    status,
    runUpdatedAt: at(minute),
  })
  const followed = (status: RunStatus, runId = "run-2") => ({ runId, status })

  it("keeps the thread on a follow-up sent from here", () => {
    const restarted = isSessionRestarted(
      snapshot("DONE", 0),
      snapshot("QUEUED", 1, "run-3"),
      followed("done", "run-3"),
    )

    expect(restarted).toBe(false)
  })

  it.each(["run-3", "run-1"])("reopens the thread on a turn it does not follow: %s", (runId) => {
    const restarted = isSessionRestarted(
      snapshot("DONE", 0),
      snapshot("DONE", 1, runId),
      followed("done"),
    )

    expect(restarted).toBe(true)
  })

  it.each([
    ["failed", "FAILED", "QUEUED"],
    ["interrupted", "INTERRUPTED", "DONE"],
  ] as const)("reopens the thread of a %s run that started again", (status, before, after) => {
    const restarted = isSessionRestarted(snapshot(before, 0), snapshot(after, 1), followed(status))

    expect(restarted).toBe(true)
  })

  it.each([
    ["FAILED", "FAILED"],
    ["INTERRUPTED", "FAILED"],
  ] as const)(
    "reopens a thread stopped as %s whose run started again and stopped as %s",
    (before, after) => {
      const restarted = isSessionRestarted(
        snapshot(before, 0),
        snapshot(after, 1),
        followed("failed"),
      )

      expect(restarted).toBe(true)
    },
  )

  it("reopens it once, the new date then being known", () => {
    const restarted = isSessionRestarted(
      snapshot("FAILED", 1),
      snapshot("FAILED", 1),
      followed("failed"),
    )

    expect(restarted).toBe(false)
  })

  it.each([
    ["running", "RUNNING", "DONE"],
    ["failed", "RUNNING", "FAILED"],
  ] as const)("keeps a thread %s that the page only catches up with", (status, before, after) => {
    const restarted = isSessionRestarted(snapshot(before, 0), snapshot(after, 1), followed(status))

    expect(restarted).toBe(false)
  })
})
