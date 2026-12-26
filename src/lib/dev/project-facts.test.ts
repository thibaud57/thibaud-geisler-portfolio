import { describe, expect, it } from "vitest"

import { featureOut, repoSpecOut } from "@/testing/agent-os-fixtures"

import { repoFeaturesOf, trackedFeaturesOf } from "./features"
import {
  currentFeatureLines,
  kanbanLines,
  lastAuditLines,
  phaseFactLines,
  repoProgressOf,
} from "./project-facts"

const card = (
  status: "PRET" | "EN_COURS" | "FAIT",
  run: "WAITING" | "RUNNING" | "DONE" | null,
) => ({
  status,
  run: run === null ? null : { status: run },
})

const trackedOf = (...specs: ReturnType<typeof repoSpecOut>[]) =>
  trackedFeaturesOf(
    repoFeaturesOf(
      [featureOut("Alertes", "alertes"), featureOut("Tendances", "tendances", { number: 2 })],
      specs,
    ),
    [],
  )

describe("phaseFactLines", () => {
  it.each([
    {
      said: "shows the first two phases that have features",
      phases: [
        { phase: "MVP", done: 2, total: 3 },
        { phase: "POST_MVP", done: 0, total: 1 },
        { phase: "SANS_FEATURE", done: 1, total: 1 },
      ],
      expected: { primary: "MVP · 2 sur 3 livrées", secondary: "Post-MVP · 0 sur 1 livrée" },
    },
    {
      said: "shows a single phase alone",
      phases: [{ phase: "SANS_FEATURE", done: 1, total: 1 }],
      expected: { primary: "Specs sans feature · 1 sur 1 livrée", secondary: null },
    },
    { said: "has nothing to show without a phase", phases: [], expected: null },
  ] as const)("$said", ({ phases, expected }) => {
    expect(phaseFactLines(phases)).toEqual(expected)
  })
})

describe("currentFeatureLines", () => {
  it("names the current feature and where it stands", () => {
    const lines = currentFeatureLines(trackedOf(repoSpecOut("tendances/01-schema")))

    expect(lines).toEqual({ primary: "Tendances", secondary: "Cadrée, 1 sub-project à lancer" })
  })

  it("has nothing to show when no feature is framed", () => {
    expect(currentFeatureLines(trackedOf())).toBeNull()
  })
})

describe("repoProgressOf", () => {
  it.each([
    {
      said: "sums up what a repository gives to the line of its project",
      features: trackedOf(repoSpecOut("tendances/01-schema")),
      expected: {
        kind: "read",
        phases: [{ phase: "MVP", done: 0, total: 2 }],
        current: { primary: "Tendances", secondary: "Cadrée, 1 sub-project à lancer" },
      },
    },
    {
      said: "says a repository that could not be read is unavailable",
      features: null,
      expected: { kind: "unavailable" },
    },
  ])("$said", ({ features, expected }) => {
    expect(repoProgressOf(features)).toEqual(expected)
  })
})

describe("kanbanLines", () => {
  it.each([
    { runs: ["WAITING", "RUNNING"], secondary: "1 run attend une réponse" },
    { runs: ["WAITING", "WAITING"], secondary: "2 runs attendent une réponse" },
    { runs: ["RUNNING", null], secondary: "1 run actif" },
    { runs: ["RUNNING", "RUNNING"], secondary: "2 runs actifs" },
    { runs: ["DONE", null], secondary: null },
  ] as const)("says the runs under the open cards: $secondary", ({ runs, secondary }) => {
    const cards = [...runs.map((run) => card("EN_COURS", run)), card("FAIT", "WAITING")]

    const lines = kanbanLines(cards)

    expect(lines).toEqual({ primary: "2 cartes ouvertes", secondary })
  })

  it.each([
    {
      said: "counts no open card among done ones",
      cards: [card("FAIT", null)],
      expected: { primary: "0 carte ouverte", secondary: null },
    },
    { said: "has nothing to show without a card", cards: [], expected: null },
  ])("$said", ({ cards, expected }) => {
    expect(kanbanLines(cards)).toEqual(expected)
  })
})

describe("lastAuditLines", () => {
  const at = new Date("2027-01-05T09:00:00Z")

  it.each([
    { status: "DONE", openFindings: 2, secondary: "2 constats ouverts" },
    { status: "RUNNING", openFindings: 0, secondary: "En cours · 0 constat ouvert" },
    { status: "FAILED", openFindings: 1, secondary: "Échec · 1 constat ouvert" },
  ] as const)("dates an audit $status", ({ status, openFindings, secondary }) => {
    const lines = lastAuditLines({ at, status }, openFindings)

    expect(lines).toEqual({ primary: "05/01/2027", secondary })
  })

  it("has nothing to show before the first audit", () => {
    expect(lastAuditLines(null, 0)).toBeNull()
  })
})
