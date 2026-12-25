import { describe, expect, it } from "vitest"

import type { ThreadStatusTexts } from "@/lib/agent-jobs/thread"
import { FOLLOW_UP_MAX_LENGTH } from "@/lib/schemas/agent-job"

import {
  composeInstructions,
  defaultFeatureOf,
  featureSlugOf,
  instructionsLengthOf,
  ownerInstructionsOf,
  presetInstructionsOf,
  sessionGroupMeta,
  sessionStatusTextsOf,
  sessionTitleOf,
} from "./spec-sessions"

const session = (overrides: Partial<Parameters<typeof sessionTitleOf>[0]> = {}) => ({
  type: "DECOUPAGE" as const,
  feature: "Alertes",
  document: null,
  title: null,
  slug: null,
  ...overrides,
})

const quickSpec = { type: "SPEC_RAPIDE" as const, slug: "alerte-envoyee-deux-fois" }

describe("sessionTitleOf", () => {
  it.each([
    {
      named: "a document session by its file",
      overrides: { type: "DOCUMENT" as const, document: "ARCHITECTURE" as const },
      expected: "ARCHITECTURE.md",
    },
    { named: "a breakdown by its feature", overrides: {}, expected: "Alertes" },
    {
      named: "a quick spec by its title",
      overrides: { ...quickSpec, title: "Alerte envoyée deux fois" },
      expected: "Alerte envoyée deux fois",
    },
    {
      named: "a quick spec without title by its slug",
      overrides: quickSpec,
      expected: "alerte-envoyee-deux-fois",
    },
  ])("names $named", ({ overrides, expected }) => {
    const input = session(overrides)

    const title = sessionTitleOf(input)

    expect(title).toBe(expected)
  })
})

describe("composeInstructions", () => {
  it("appends the addresses after the instructions", () => {
    const composed = composeInstructions("Découper par canal.", [
      "https://docs.example.com",
      "https://docs.example.com/alertes",
    ])

    expect(composed).toBe(
      "Découper par canal.\n\nSources :\n- https://docs.example.com\n- https://docs.example.com/alertes",
    )
  })

  it("adds nothing without address", () => {
    const composed = composeInstructions("Découper par canal.", [])

    expect(composed).toBe("Découper par canal.")
  })

  it("starts with the addresses when there is no instruction", () => {
    const composed = composeInstructions("", ["https://docs.example.com"])

    expect(composed).toBe("Sources :\n- https://docs.example.com")
  })
})

describe("ownerInstructionsOf", () => {
  const urls = ["https://docs.example.com", "http://example.test/cadrage"]
  const sourceNames = ["cadrage-alertes.pdf", ...urls]

  it.each(["Découper par canal.", "Sources : la BRAINSTORM.\n\nPuis le RECAP.", ""])(
    "gives back the instructions the addresses were joined after: %j",
    (instructions) => {
      const composed = composeInstructions(instructions, urls)

      const owned = ownerInstructionsOf(composed, sourceNames)

      expect(owned).toBe(instructions)
    },
  )

  it.each([
    "Lire les sources :\n- https://docs.example.com",
    "Sources :\n- https://other.example.com",
  ])("keeps whole what was not joined by the launch: %j", (instructions) => {
    const owned = ownerInstructionsOf(instructions, sourceNames)

    expect(owned).toBe(instructions)
  })

  it("keeps the instructions of a session without address", () => {
    const owned = ownerInstructionsOf("Sources :\n- la BRAINSTORM", ["cadrage-alertes.pdf"])

    expect(owned).toBe("Sources :\n- la BRAINSTORM")
  })
})

describe("presetInstructionsOf", () => {
  it("cuts the notes of a card at the limit once cleaned", () => {
    const notes = `\r\n${"a".repeat(FOLLOW_UP_MAX_LENGTH - 2)}\r\n\tsuite`

    const preset = presetInstructionsOf(notes)

    expect(preset).toEqual({
      text: `${"a".repeat(FOLLOW_UP_MAX_LENGTH - 2)}\n `,
      truncated: true,
    })
  })

  it("keeps notes that fit, and gives an empty text without notes", () => {
    const presets = [presetInstructionsOf("Alerte\ten double."), presetInstructionsOf(null)]

    expect(presets).toEqual([
      { text: "Alerte en double.", truncated: false },
      { text: "", truncated: false },
    ])
  })
})

describe("featureSlugOf", () => {
  it.each([
    { name: "Feature 3", slug: "" },
    { name: "Feature 3 - (v2)", slug: "" },
    { name: "Feature 3 - Alertes", slug: "alertes" },
    { name: "Alertes (v2) de veille", slug: "alertes-de-veille" },
    { name: "Alertes — envoi groupé", slug: "alertes" },
  ])("derives the slug $slug from $name", ({ name, slug }) => {
    const derived = featureSlugOf(name)

    expect(derived).toBe(slug)
  })
})

describe("instructionsLengthOf", () => {
  it("counts the instructions and the addresses joined after them, in code points", () => {
    const length = instructionsLengthOf("Veille 🚀", ["https://docs.example.com"])

    expect(length).toBe(Array.from("Veille 🚀\n\nSources :\n- https://docs.example.com").length)
  })
})

describe("defaultFeatureOf", () => {
  const features = [
    { title: "Collecte", hasCards: true },
    { title: "Alertes", hasCards: false },
  ]

  it.each([
    {
      named: "the first feature without cards for a breakdown",
      type: "DECOUPAGE" as const,
      listed: features,
      expected: { kind: "listed", title: "Alertes" },
    },
    {
      named: "a new feature for a breakdown when every feature has cards",
      type: "DECOUPAGE" as const,
      listed: features.slice(0, 1),
      expected: { kind: "new" },
    },
    {
      named: "the first feature for a document",
      type: "DOCUMENT" as const,
      listed: features,
      expected: { kind: "listed", title: "Collecte" },
    },
    {
      named: "the first feature for a quick spec",
      type: "SPEC_RAPIDE" as const,
      listed: features,
      expected: { kind: "listed", title: "Collecte" },
    },
  ])("preselects $named", ({ type, listed, expected }) => {
    const choice = defaultFeatureOf(listed, { type, fromCard: false })

    expect(choice).toEqual(expected)
  })

  it("leaves the feature of a card to be chosen", () => {
    const choice = defaultFeatureOf(features, { type: "SPEC_RAPIDE", fromCard: true })

    expect(choice).toBeNull()
  })

  it("proposes a new feature when the repository lists none, from a card too", () => {
    const choice = defaultFeatureOf([], { type: "SPEC_RAPIDE", fromCard: true })

    expect(choice).toEqual({ kind: "new" })
  })
})

describe("sessionStatusTextsOf", () => {
  const session = { abandoned: false, pullRequest: null, relaunchOnly: false }
  const linesOf = (texts: ThreadStatusTexts) => [texts.failed("Quota atteint"), texts.interrupted]

  it.each([null, { state: "OPEN" as const }])(
    "invites to answer or retry while the session takes a message: %j",
    (pullRequest) => {
      const texts = sessionStatusTextsOf({ ...session, pullRequest })

      expect(linesOf(texts)).toEqual([
        "Quota atteint · répondez ou relancez la session",
        "Arrêtée depuis l'admin · répondez ou relancez la session",
      ])
    },
  )

  it.each([
    { pullRequest: { state: "MERGED" as const }, relaunchOnly: false },
    { pullRequest: { state: "CLOSED" as const }, relaunchOnly: false },
    { pullRequest: null, relaunchOnly: true },
  ])("invites only to retry once the field is closed: %j", (closed) => {
    const texts = sessionStatusTextsOf({ ...session, ...closed })

    expect(linesOf(texts)).toEqual([
      "Quota atteint · relancez la session",
      "Arrêtée depuis l'admin · relancez la session",
    ])
  })

  it("invites neither to answer nor to retry an abandoned session", () => {
    const texts = sessionStatusTextsOf({ ...session, abandoned: true, relaunchOnly: true })

    expect(linesOf(texts)).toEqual(["Quota atteint", "Arrêtée depuis l'admin"])
  })

  it("keeps the same texts from one reading to the next", () => {
    const first = sessionStatusTextsOf({ ...session, relaunchOnly: true })

    expect(sessionStatusTextsOf({ ...session, relaunchOnly: true })).toBe(first)
  })
})

describe("sessionGroupMeta", () => {
  const inPullRequest = (number: number, state: "OPEN" | "MERGED" | "CLOSED") => ({
    pullRequest: { url: `https://github.com/acme/agent-veille/pull/${String(number)}`, state },
  })

  it("counts each open pull request once, whatever the number of its sessions", () => {
    const sessions = [
      inPullRequest(148, "OPEN"),
      inPullRequest(148, "OPEN"),
      inPullRequest(149, "OPEN"),
      inPullRequest(150, "MERGED"),
      inPullRequest(151, "CLOSED"),
      { pullRequest: null },
    ]

    const meta = sessionGroupMeta(sessions)

    expect(meta).toBe("6 sessions · 2 PR à relire")
  })

  it("says nothing of pull requests when none is left to review", () => {
    const sessions = [inPullRequest(150, "MERGED")]

    const meta = sessionGroupMeta(sessions)

    expect(meta).toBe("1 session")
  })
})
