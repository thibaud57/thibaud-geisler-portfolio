import { describe, expect, it } from "vitest"

import type { DevFindingSeverity, DevRunStatus } from "@/generated/prisma/client"

import {
  auditDateLabel,
  auditDeleteDescription,
  auditEmptyStateOf,
  auditFindingsSummary,
  auditProgressText,
  auditResultOf,
  findingGroupMeta,
  cardNotesOf,
  cardPriorityOf,
  cardTitleOf,
  compareFindings,
  isOpenFinding,
  openFindings,
  shownFindingState,
  type DevAuditKind,
  type ShownFindingState,
} from "./audits"

const audit = (id: string, projectId: string, day: number, status: DevRunStatus = "DONE") => ({
  id,
  project: { id: projectId },
  kind: "DEPOT" as DevAuditKind,
  status,
  runCreatedAt: new Date(Date.UTC(2027, 0, day)),
})

const siteAudit = (id: string, projectId: string, day: number) => ({
  ...audit(id, projectId, day),
  kind: "SITE" as const,
})

const finding = (id: string, auditId: string, shownState: ShownFindingState = "OUVERT") => ({
  id,
  audit: { id: auditId },
  shownState,
})

const idsOf = (findings: readonly { id: string }[]) => findings.map(({ id }) => id)

describe("shownFindingState", () => {
  it.each([
    { state: "OUVERT", card: { status: "BACKLOG" }, expected: "CARTE_CREEE", held: "an open card" },
    { state: "OUVERT", card: { status: "FAIT" }, expected: "CORRIGE", held: "a done card" },
    { state: "OUVERT", card: null, expected: "OUVERT", held: "no card" },
    { state: "ACCEPTE", card: null, expected: "ACCEPTE", held: "no card" },
  ] as const)(
    "shows $expected for a finding recorded $state with $held",
    ({ state, card, expected }) => {
      expect(shownFindingState({ state, card })).toBe(expected)
    },
  )
})

describe("openFindings", () => {
  it("keeps the last audit of each kind", () => {
    const audits = [
      audit("depot-1", "veille", 1),
      audit("depot-2", "veille", 2),
      siteAudit("site-1", "veille", 3),
      siteAudit("site-2", "veille", 4),
    ]
    const findings = audits.map(({ id }) => finding(`constat-${id}`, id))

    const kept = openFindings(findings, audits)

    expect(idsOf(kept)).toEqual(["constat-depot-2", "constat-site-2"])
  })

  it("keeps the findings of the last finished audit of each project", () => {
    const audits = [
      audit("veille-1", "veille", 1),
      audit("veille-2", "veille", 2),
      audit("facture-1", "facture", 1),
    ]
    const findings = [
      finding("old", "veille-1"),
      finding("new", "veille-2"),
      finding("other", "facture-1"),
    ]

    const kept = openFindings(findings, audits)

    expect(idsOf(kept)).toEqual(["new", "other"])
  })

  it("adds older findings whose card is still open", () => {
    const audits = [audit("veille-1", "veille", 1), audit("veille-2", "veille", 2)]
    const findings = [
      finding("carded", "veille-1", "CARTE_CREEE"),
      finding("done", "veille-1", "CORRIGE"),
      finding("forgotten", "veille-1"),
      finding("new", "veille-2"),
    ]

    const kept = openFindings(findings, audits)

    expect(idsOf(kept)).toEqual(["carded", "new"])
  })

  it.each(["FAILED", "RUNNING"] as const)(
    "ignores a %s audit when choosing the last one",
    (status) => {
      const audits = [audit("veille-1", "veille", 1), audit("veille-2", "veille", 2, status)]

      const kept = openFindings([finding("old", "veille-1")], audits)

      expect(idsOf(kept)).toEqual(["old"])
    },
  )

  it("picks the last audit by the creation date of its run", () => {
    const audits = [audit("recorded-first", "veille", 2), audit("recorded-last", "veille", 1)]
    const findings = [finding("recent", "recorded-first"), finding("stale", "recorded-last")]

    const kept = openFindings(findings, audits)

    expect(idsOf(kept)).toEqual(["recent"])
  })
})

describe("compareFindings", () => {
  it("sorts findings by severity, then by their position in the audit", () => {
    const findings = [
      { severity: "BASSE", position: 0 },
      { severity: "MOYENNE", position: 3 },
      { severity: "CRITIQUE", position: 2 },
      { severity: "MOYENNE", position: 1 },
      { severity: "HAUTE", position: 4 },
    ] as const

    const sorted = findings.toSorted(compareFindings)

    expect(sorted.map(({ severity, position }) => `${severity} ${position}`)).toEqual([
      "CRITIQUE 2",
      "HAUTE 4",
      "MOYENNE 1",
      "MOYENNE 3",
      "BASSE 0",
    ])
  })
})

describe("cardPriorityOf", () => {
  it.each([
    ["CRITIQUE", "HAUTE"],
    ["HAUTE", "HAUTE"],
    ["MOYENNE", "MOYENNE"],
    ["BASSE", "BASSE"],
  ] as const)("maps the severity %s to the priority %s of a card", (severity, priority) => {
    expect(cardPriorityOf(severity)).toBe(priority)
  })
})

describe("cardTitleOf", () => {
  it("brings the title of a card back to one line", () => {
    const title = cardTitleOf("Flux lu\r\nsans délai\nd'expiration")

    expect(title).toBe("Flux lu sans délai d'expiration")
  })
})

describe("cardNotesOf", () => {
  const detail = "Un flux qui ne répond pas bloque la collecte."

  it.each([
    {
      written: "the detail then the file and its line",
      place: { page: null, path: "src/feed.ts", line: 42 },
      expected: `${detail}\n\nsrc/feed.ts:42`,
    },
    {
      written: "the detail then the file without a line",
      place: { page: null, path: "src/feed.ts", line: null },
      expected: `${detail}\n\nsrc/feed.ts`,
    },
    {
      written: "the detail alone without page nor file",
      place: { page: null, path: null, line: null },
      expected: detail,
    },
    {
      written: "the page before the file",
      place: { page: "/fr/services", path: "src/feed.ts", line: 42 },
      expected: `${detail}\n\n/fr/services\nsrc/feed.ts:42`,
    },
    {
      written: "the page alone when no file was found",
      place: { page: "/fr/services", path: null, line: null },
      expected: `${detail}\n\n/fr/services`,
    },
  ])("writes $written in the notes", ({ place, expected }) => {
    const notes = cardNotesOf({ detail, ...place })

    expect(notes).toBe(expected)
  })
})

describe("isOpenFinding", () => {
  it.each([
    ["OUVERT", true],
    ["CARTE_CREEE", true],
    ["CORRIGE", false],
    ["ACCEPTE", false],
  ] as const)("counts a finding shown %s as open: %s", (state, expected) => {
    const open = isOpenFinding(state)

    expect(open).toBe(expected)
  })
})

describe("findingGroupMeta", () => {
  it.each([
    {
      said: "counts the findings then the open ones, a carded one included",
      shown: ["OUVERT", "CARTE_CREEE", "CORRIGE", "ACCEPTE"],
      expected: "4 constats · 2 ouverts",
    },
    {
      said: "drops the open count when nothing is left open",
      shown: ["ACCEPTE"],
      expected: "1 constat",
    },
  ] as const)("$said", ({ shown, expected }) => {
    const meta = findingGroupMeta(shown.map((shownState) => ({ shownState })))

    expect(meta).toBe(expected)
  })
})

describe("auditFindingsSummary", () => {
  it("counts the findings then those of the highest severity", () => {
    const audit = {
      status: "DONE",
      findingCount: 3,
      topSeverity: { severity: "MOYENNE", count: 2 },
    } as const

    const summary = auditFindingsSummary(audit)

    expect(summary).toEqual({ primary: "3 constats", secondary: "dont 2 moyennes" })
  })

  it.each([
    { status: "DONE", expected: { primary: "Aucun", secondary: null } },
    { status: "RUNNING", expected: null },
    { status: "FAILED", expected: null },
  ] as const)("says $expected for a $status audit without finding", ({ status, expected }) => {
    const summary = auditFindingsSummary({ status, findingCount: 0, topSeverity: null })

    expect(summary).toEqual(expected)
  })
})

describe("auditDateLabel", () => {
  const runCreatedAt = new Date("2027-01-04T09:00:00Z")

  it.each([
    {
      said: "gives the date, the time and the duration of a finished audit",
      startedAt: new Date("2027-01-04T09:01:00Z"),
      finishedAt: new Date("2027-01-04T09:07:40Z"),
      expected: "04/01/2027 · 10:00 · 6 min",
    },
    {
      said: "has no duration while the audit runs",
      startedAt: runCreatedAt,
      finishedAt: null,
      expected: "04/01/2027 · 10:00",
    },
  ])("$said", ({ startedAt, finishedAt, expected }) => {
    const label = auditDateLabel({ runCreatedAt, startedAt, finishedAt })

    expect(label).toBe(expected)
  })
})

describe("auditDeleteDescription", () => {
  it.each([
    [0, "Aucun constat n'y est rattaché."],
    [1, "Son constat part avec lui ; sa carte, s'il en a une, reste dans le Kanban."],
    [3, "Ses 3 constats partent avec lui ; leurs cartes restent dans le Kanban."],
  ])("says what leaves with %i findings", (count, expected) => {
    expect(auditDeleteDescription(count)).toBe(expected)
  })
})

describe("auditEmptyStateOf", () => {
  const pending = "Les constats arrivent d'un bloc à la fin de l'audit."
  const stopped = "L'audit s'est arrêté avant de rendre ses constats."

  it.each([
    { status: "QUEUED", failureReason: null, title: "Audit en file", description: pending },
    { status: "RUNNING", failureReason: null, title: "Audit en cours", description: pending },
    { status: "WAITING", failureReason: null, title: "Audit en cours", description: pending },
    {
      status: "DONE",
      failureReason: null,
      title: "Aucun constat",
      description: "L'audit n'a rien relevé.",
    },
    { status: "FAILED", failureReason: null, title: "Audit en échec", description: stopped },
    { status: "INTERRUPTED", failureReason: null, title: "Audit interrompu", description: stopped },
    {
      status: "FAILED",
      failureReason: "scanner_failed",
      title: "Audit en échec",
      description: "Scanner d'audit en échec : l'audit s'est arrêté avant de rendre ses constats.",
    },
    {
      status: "INTERRUPTED",
      failureReason: "worker_lost",
      title: "Audit interrompu",
      description: "Session perdue : l'audit s'est arrêté avant de rendre ses constats.",
    },
    {
      status: "FAILED",
      failureReason: "findings_lost",
      title: "Audit en échec",
      description: "Constats perdus : relancez l'audit.",
    },
  ] as const)(
    "says why a $status audit with reason $failureReason has no finding",
    ({ status, failureReason, title, description }) => {
      expect(auditEmptyStateOf({ status, failureReason, kind: "DEPOT", runKept: true })).toEqual({
        title,
        description,
      })
    },
  )

  const silent = "Aucun constat rendu : voir le fil du run."

  it.each([
    { status: "FAILED", failureReason: null, description: silent },
    // Site injoignable : la commande n'écrit aucun fichier de constats
    { status: "FAILED", failureReason: "findings_unreadable", description: silent },
    {
      status: "FAILED",
      failureReason: "worker_lost",
      description: "Session perdue : l'audit s'est arrêté avant de rendre ses constats.",
    },
    {
      status: "FAILED",
      failureReason: "findings_lost",
      description: "Constats perdus : relancez l'audit.",
    },
    { status: "INTERRUPTED", failureReason: null, description: stopped },
  ] as const)(
    "says why a $status site audit with reason $failureReason has no finding",
    ({ status, failureReason, description }) => {
      const empty = auditEmptyStateOf({ status, failureReason, kind: "SITE", runKept: true })

      expect(empty.description).toBe(description)
    },
  )

  it.each([
    { failureReason: null, description: stopped },
    {
      failureReason: "findings_unreadable",
      description:
        "Findings d'audit illisibles : l'audit s'est arrêté avant de rendre ses constats.",
    },
  ])(
    "does not send to the thread of a purged site audit with reason $failureReason",
    ({ failureReason, description }) => {
      const audit = { status: "FAILED", failureReason, kind: "SITE", runKept: false } as const

      const empty = auditEmptyStateOf(audit)

      expect(empty.description).toBe(description)
    },
  )
})

describe("auditProgressText", () => {
  const startedAt = new Date("2027-01-04T09:00:00Z")
  const finishedAt = new Date("2027-01-04T09:06:00Z")

  it.each([
    { status: "QUEUED", start: startedAt, expected: "Démarre dès qu'une place se libère." },
    { status: "RUNNING", start: startedAt, expected: "Audit en cours." },
    { status: "DONE", start: startedAt, expected: "Audit terminé en 6 min." },
    { status: "DONE", start: null, expected: "Audit terminé." },
    { status: "FAILED", start: startedAt, expected: "Audit en échec." },
    { status: "INTERRUPTED", start: startedAt, expected: "Audit interrompu." },
  ] as const)("describes a $status audit as $expected", ({ status, start, expected }) => {
    expect(auditProgressText({ status, startedAt: start, finishedAt })).toBe(expected)
  })
})

describe("auditResultOf", () => {
  const withSeverity = (severity: DevFindingSeverity, card: object | null = null) => ({
    severity,
    card,
  })

  it.each([
    {
      said: "counts the findings by severity, the most severe first, then their cards",
      findings: [
        withSeverity("MOYENNE", {}),
        withSeverity("CRITIQUE"),
        withSeverity("MOYENNE", {}),
      ],
      expected: { findings: "3 constats : 1 critique, 2 moyennes", cards: "2 cartes créées" },
    },
    {
      said: "keeps the singular of a lone finding and of its card",
      findings: [withSeverity("BASSE", {})],
      expected: { findings: "1 constat : 1 basse", cards: "1 carte créée" },
    },
    {
      said: "has nothing to count without finding or card",
      findings: [],
      expected: { findings: null, cards: null },
    },
  ])("$said", ({ findings, expected }) => {
    expect(auditResultOf(findings)).toEqual(expected)
  })
})
