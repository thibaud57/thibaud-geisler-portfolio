import { describe, expect, it } from "vitest"

import type { DevFindingSeverity, DevRunStatus } from "@/generated/prisma/client"

import {
  auditDateLabel,
  auditDeleteDescription,
  auditEmptyStateOf,
  auditFindingsSummary,
  auditGroupMeta,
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
    { path: "src/feed.ts", line: 42, location: "src/feed.ts:42" },
    { path: "src/feed.ts", line: null, location: "src/feed.ts" },
  ])("writes the detail then $location in the notes", ({ path, line, location }) => {
    const notes = cardNotesOf({ detail, page: null, path, line })

    expect(notes).toBe(`${detail}\n\n${location}`)
  })

  it("leaves the path out when there is none", () => {
    const notes = cardNotesOf({ detail, page: null, path: null, line: null })

    expect(notes).toBe(detail)
  })

  it("writes the page before the file in the notes of a card", () => {
    const notes = cardNotesOf({ detail, page: "/fr/services", path: "src/feed.ts", line: 42 })

    expect(notes).toBe(`${detail}\n\n/fr/services\nsrc/feed.ts:42`)
  })

  it("writes the page alone when no file was found", () => {
    const notes = cardNotesOf({ detail, page: "/fr/services", path: null, line: null })

    expect(notes).toBe(`${detail}\n\n/fr/services`)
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

describe("auditGroupMeta", () => {
  it.each([
    { openCounts: [3, 2], expected: "2 audits · 5 constats ouverts" },
    { openCounts: [1], expected: "1 audit · 1 constat ouvert" },
    { openCounts: [0, 0], expected: "2 audits" },
  ])("reads $expected", ({ openCounts, expected }) => {
    const meta = auditGroupMeta(openCounts.map((openCount) => ({ openCount })))

    expect(meta).toBe(expected)
  })
})

describe("findingGroupMeta", () => {
  it("counts the findings then the open ones, a carded one included", () => {
    const shown = ["OUVERT", "CARTE_CREEE", "CORRIGE", "ACCEPTE"] as const

    const meta = findingGroupMeta(shown.map((shownState) => ({ shownState })))

    expect(meta).toBe("4 constats · 2 ouverts")
  })

  it("drops the open count when nothing is left open", () => {
    const meta = findingGroupMeta([{ shownState: "ACCEPTE" }])

    expect(meta).toBe("1 constat")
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

  it("gives the date, the time and the duration of a finished audit", () => {
    const label = auditDateLabel({
      runCreatedAt,
      startedAt: new Date("2027-01-04T09:01:00Z"),
      finishedAt: new Date("2027-01-04T09:07:40Z"),
    })

    expect(label).toBe("04/01/2027 · 10:00 · 6 min")
  })

  it("has no duration while the audit runs", () => {
    const label = auditDateLabel({ runCreatedAt, startedAt: runCreatedAt, finishedAt: null })

    expect(label).toBe("04/01/2027 · 10:00")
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
    { status: "QUEUED", expected: "Démarre dès qu'une place se libère." },
    { status: "RUNNING", expected: "Audit en cours." },
    { status: "DONE", expected: "Audit terminé en 6 min." },
    { status: "FAILED", expected: "Audit en échec." },
    { status: "INTERRUPTED", expected: "Audit interrompu." },
  ] as const)("describes the progress of a $status audit", ({ status, expected }) => {
    expect(auditProgressText({ status, startedAt, finishedAt })).toBe(expected)
  })

  it("leaves the duration out of a finished audit with no known start", () => {
    expect(auditProgressText({ status: "DONE", startedAt: null, finishedAt })).toBe(
      "Audit terminé.",
    )
  })
})

describe("auditResultOf", () => {
  const withSeverity = (severity: DevFindingSeverity, card: object | null = null) => ({
    severity,
    card,
  })

  it("counts the findings by severity, the most severe first, then their cards", () => {
    const result = auditResultOf([
      withSeverity("MOYENNE", {}),
      withSeverity("CRITIQUE"),
      withSeverity("MOYENNE", {}),
    ])

    expect(result).toEqual({
      findings: "3 constats : 1 critique, 2 moyennes",
      cards: "2 cartes créées",
    })
  })

  it("keeps the singular of a lone finding and of its card", () => {
    expect(auditResultOf([withSeverity("BASSE", {})])).toEqual({
      findings: "1 constat : 1 basse",
      cards: "1 carte créée",
    })
  })

  it("has nothing to count without finding or card", () => {
    expect(auditResultOf([])).toEqual({ findings: null, cards: null })
  })
})
