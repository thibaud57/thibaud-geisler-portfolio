import type { RunOut } from "@/generated/agent-os"
import type { DevCardStatus, DevPullRequestState, DevRunStatus } from "@/generated/prisma/client"

import {
  cardLaunchOf,
  cardRunActions,
  cardRunTargetOf,
  cardStatusAfter,
  isEngagingRun,
  openRunCounts,
  type CardLaunch,
  type CardRunAction,
} from "./card-runs"

type LaunchableCard = Parameters<typeof cardLaunchOf>[0]
type RunState = Parameters<typeof cardStatusAfter>[0]["after"]

const card = (overrides: Partial<LaunchableCard> = {}): LaunchableCard => ({
  status: "PRET",
  subproject: null,
  sentryIssue: null,
  title: "Alerte envoyée deux fois",
  repo: "acme/agent-veille",
  projectStatus: "ACTIF",
  session: null,
  specPending: false,
  pullRequest: null,
  ...overrides,
})

const subprojectCard = (status: DevCardStatus) => card({ status, subproject: "alertes/01-schema" })
const sentryCard = (status: DevCardStatus) => card({ status, sentryIssue: "ACME-WEB-16" })

const featureOf = (...statuses: DevCardStatus[]) => statuses.map((status) => ({ status }))

const IMPLEMENTATION: CardLaunch = {
  kind: "implementation",
  featureSlug: "alertes",
  subproject: "01",
}
const CORRECTION: CardLaunch = {
  kind: "correction",
  slug: "alerte-envoyee-deux-fois",
  sentryIssue: "ACME-WEB-16",
}
const FINALIZE: CardLaunch = { kind: "finalize", featureSlug: "alertes" }
const NONE: CardLaunch = { kind: "none" }
const WRITE_SPEC: CardLaunch = { kind: "write_spec" }
const BLOCKED: CardLaunch = { kind: "blocked", reason: "no_repo" }

const run = (status: DevRunStatus, abandoned = false): RunState => ({ status, abandoned })

describe("cardLaunchOf", () => {
  it.each(
    [
      {
        case: "a sub-project in backlog",
        input: subprojectCard("BACKLOG"),
        launch: IMPLEMENTATION,
      },
      { case: "a ready sub-project", input: subprojectCard("PRET"), launch: IMPLEMENTATION },
      {
        case: "a sub-project in progress",
        input: subprojectCard("EN_COURS"),
        launch: IMPLEMENTATION,
      },
      { case: "a Sentry issue in backlog", input: sentryCard("BACKLOG"), launch: CORRECTION },
      { case: "a ready Sentry issue", input: sentryCard("PRET"), launch: CORRECTION },
      { case: "a Sentry issue in progress", input: sentryCard("EN_COURS"), launch: CORRECTION },
      {
        case: "a sub-project carrying a Sentry issue",
        input: card({ subproject: "alertes/01-schema", sentryIssue: "ACME-WEB-16" }),
        launch: IMPLEMENTATION,
      },
      { case: "a finished feature", input: subprojectCard("EN_REVUE"), launch: FINALIZE },
      {
        case: "a project without repository",
        input: card({ subproject: "alertes/01-schema", repo: null }),
        launch: BLOCKED,
      },
      {
        case: "a done card of a project without repository",
        input: card({ status: "FAIT", repo: null }),
        launch: BLOCKED,
      },
    ].map((row) => ({ ...row, kind: row.launch.kind })),
  )("launches $kind for $case", ({ input, launch }) => {
    const result = cardLaunchOf(input, featureOf(input.status))

    expect(result).toEqual(launch)
  })

  it.each<[DevCardStatus, CardLaunch]>([
    ["EN_REVUE", FINALIZE],
    ["FAIT", FINALIZE],
    ["BACKLOG", NONE],
    ["PRET", NONE],
    ["EN_COURS", NONE],
  ])(
    "offers the closing run only when every card of the feature is in review or done (%s)",
    (sibling, launch) => {
      const result = cardLaunchOf(subprojectCard("EN_REVUE"), featureOf("EN_REVUE", sibling))

      expect(result).toEqual(launch)
    },
  )

  it.each<[DevPullRequestState, CardLaunch]>([
    ["OPEN", NONE],
    ["CLOSED", FINALIZE],
    ["MERGED", FINALIZE],
  ])("offers no closing run while a pull request is open (%s)", (state, launch) => {
    const input = { ...subprojectCard("EN_REVUE"), pullRequest: { state } }

    const result = cardLaunchOf(input, featureOf("EN_REVUE"))

    expect(result).toEqual(launch)
  })

  it.each([
    ["a done sub-project", subprojectCard("FAIT")],
    ["a done Sentry issue", sentryCard("FAIT")],
    ["a card in review without reference", card({ status: "EN_REVUE" })],
  ])(
    "offers no launch on a done card, nor on one in review without reference: %s",
    (_case, input) => {
      const result = cardLaunchOf(input, featureOf(input.status))

      expect(result).toEqual(NONE)
    },
  )

  it.each<[string, LaunchableCard, DevCardStatus[], CardLaunch]>([
    ["offers to write the spec of a card without reference", card(), [], WRITE_SPEC],
    [
      "offers no spec to write on a card of an archived project",
      card({ projectStatus: "ARCHIVE" }),
      [],
      NONE,
    ],
    [
      "does not launch a backlog card whose spec is not merged yet",
      { ...subprojectCard("BACKLOG"), specPending: true },
      [],
      { kind: "blocked", reason: "spec_not_merged" },
    ],
    [
      "offers nothing on a done card, merged spec or not",
      { ...subprojectCard("FAIT"), specPending: true },
      [],
      NONE,
    ],
    [
      "does not implement again a sub-project already in review",
      subprojectCard("EN_REVUE"),
      ["EN_REVUE", "PRET"],
      NONE,
    ],
    ["offers no correction on a card already in review", sentryCard("EN_REVUE"), [], NONE],
  ])("%s", (_case, input, statuses, launch) => {
    const result = cardLaunchOf(input, featureOf(...statuses))

    expect(result).toEqual(launch)
  })

  it.each([
    ["a card without reference", card({ session: { id: "session-1" } })],
    ["a sub-project", card({ subproject: "alertes/01-schema", session: { id: "session-1" } })],
  ])("offers nothing while its session runs: %s", (_case, input) => {
    const result = cardLaunchOf(input, featureOf(input.status))

    expect(result).toEqual(NONE)
  })

  it.each(["PRET", "EN_COURS"] as const)(
    "keeps a %s card launchable when a later session rewrites its spec",
    (status) => {
      const result = cardLaunchOf({ ...subprojectCard(status), specPending: true }, [])

      expect(result).toEqual(IMPLEMENTATION)
    },
  )

  it.each([
    {
      said: "builds the correction slug from the title",
      input: sentryCard("PRET"),
      slug: "alerte-envoyee-deux-fois",
    },
    {
      said: "falls back to the Sentry id when the title gives no slug",
      input: card({ title: "???", sentryIssue: "ACME_WEB-16" }),
      slug: "acme-web-16",
    },
  ])("$said", ({ input, slug }) => {
    const result = cardLaunchOf(input, [])

    expect(result).toMatchObject({ slug })
  })
})

describe("cardRunActions", () => {
  it.each<[string, RunState | null, CardLaunch, CardRunAction[]]>([
    ["a queued run", run("QUEUED"), IMPLEMENTATION, ["stop"]],
    ["a running run", run("RUNNING"), IMPLEMENTATION, ["stop"]],
    ["a waiting run", run("WAITING"), IMPLEMENTATION, ["stop"]],
    ["a running run with nothing to launch", run("RUNNING"), NONE, ["stop"]],
    ["a failed run", run("FAILED"), IMPLEMENTATION, ["abandon", "retry"]],
    ["a stopped run", run("INTERRUPTED"), IMPLEMENTATION, ["abandon", "retry"]],
    ["a failed run with nothing to launch", run("FAILED"), NONE, ["abandon", "retry"]],
    ["a done run of a finished feature", run("DONE"), FINALIZE, ["launch"]],
    ["a done run with nothing left", run("DONE"), NONE, []],
    ["a card never run", null, CORRECTION, ["launch"]],
    ["a card with nothing to run", null, NONE, []],
    ["a card whose spec is to write", null, WRITE_SPEC, ["write_spec"]],
    ["a project without repository", null, BLOCKED, []],
  ])("offers the actions of %s", (_case, lastRun, launch, actions) => {
    const result = cardRunActions(lastRun, launch)

    expect(result).toEqual(actions)
  })
})

describe("cardStatusAfter", () => {
  const change = (before: RunState | null, after: RunState) => ({
    type: "IMPLEMENTATION" as const,
    before,
    after,
  })

  it.each<[string, RunState | null, RunState]>([
    ["launched", null, run("QUEUED")],
    ["restarted after a failure", run("FAILED"), run("QUEUED")],
    ["restarted after a stop", run("INTERRUPTED"), run("RUNNING")],
  ])("starts the card when its run is %s", (_case, before, after) => {
    const result = cardStatusAfter(change(before, after), "PRET")

    expect(result).toBe("EN_COURS")
  })

  it.each<[string, RunState | null, RunState, DevCardStatus]>([
    [
      "moves a card in progress to review when its run is done",
      run("RUNNING"),
      run("DONE"),
      "EN_REVUE",
    ],
    [
      "does not move a card brought back in progress when its old run is read again",
      run("DONE"),
      run("DONE"),
      "EN_COURS",
    ],
    ["sends an abandoned card back to ready", run("FAILED"), run("FAILED", true), "PRET"],
    [
      "moves no card for an abandoned run read again with another status",
      run("RUNNING", true),
      run("FAILED", true),
      "EN_COURS",
    ],
    ["moves no card for a run first seen abandoned", null, run("FAILED", true), "EN_COURS"],
  ])("%s", (_case, before, after, expected) => {
    const result = cardStatusAfter(change(before, after), "EN_COURS")

    expect(result).toBe(expected)
  })

  it.each<DevCardStatus>(["FAIT", "BACKLOG"])(
    "does not move a %s card to review when its followed run is done",
    (card) => {
      const result = cardStatusAfter(change(run("RUNNING"), run("DONE")), card)

      expect(result).toBe(card)
    },
  )

  it.each<[DevCardStatus, DevCardStatus]>([
    ["PRET", "EN_REVUE"],
    ["FAIT", "FAIT"],
  ])("reads a run first seen done on a %s card as %s", (card, expected) => {
    const result = cardStatusAfter(change(null, run("DONE")), card)

    expect(result).toBe(expected)
  })

  it.each<DevRunStatus>(["FAILED", "INTERRUPTED"])("leaves the card of a %s run", (status) => {
    const result = cardStatusAfter(change(run("RUNNING"), run(status)), "EN_COURS")

    expect(result).toBe("EN_COURS")
  })

  it.each<[DevRunStatus, DevRunStatus]>([
    ["QUEUED", "RUNNING"],
    ["RUNNING", "WAITING"],
    ["WAITING", "RUNNING"],
    ["RUNNING", "RUNNING"],
  ])("leaves a card moved by hand where it is (%s then %s)", (before, after) => {
    const result = cardStatusAfter(change(run(before), run(after)), "BACKLOG")

    expect(result).toBe("BACKLOG")
  })

  it.each<DevCardStatus>(["FAIT", "BACKLOG"])(
    "leaves a %s card when its run is abandoned",
    (card) => {
      const result = cardStatusAfter(change(run("FAILED"), run("FAILED", true)), card)

      expect(result).toBe(card)
    },
  )

  it.each<[RunState | null, RunState]>([
    [null, run("QUEUED")],
    [run("RUNNING"), run("DONE")],
    [run("FAILED"), run("FAILED", true)],
  ])("moves no card for a closing run", (before, after) => {
    const result = cardStatusAfter(
      { ...change(before, after), type: "FINALIZE" },
      before === null ? "EN_REVUE" : "EN_COURS",
    )

    expect(result).toBe(before === null ? "EN_REVUE" : "EN_COURS")
  })
})

describe("isEngagingRun", () => {
  it.each<[string, DevRunStatus | null, boolean]>([
    ["no run", null, false],
    ["a done run", "DONE", false],
    ["a failed run", "FAILED", true],
    ["a stopped run", "INTERRUPTED", true],
    ["a waiting run", "WAITING", true],
  ])("tells whether %s holds its card", (_case, status, engaged) => {
    const result = isEngagingRun(status && { status })

    expect(result).toBe(engaged)
  })
})

describe("openRunCounts", () => {
  it("counts the runs of the open cards, the waiting ones among the active", () => {
    const counts = openRunCounts([
      { status: "EN_COURS", run: { status: "WAITING" } },
      { status: "EN_COURS", run: { status: "RUNNING" } },
      { status: "PRET", run: { status: "DONE" } },
      { status: "PRET", run: null },
      { status: "FAIT", run: { status: "WAITING" } },
    ])

    expect(counts).toEqual({ waitingRuns: 1, activeRuns: 2 })
  })
})

describe("cardRunTargetOf", () => {
  const repo = "acme/agent-veille"

  it.each<[RunOut["request"], ReturnType<typeof cardRunTargetOf>]>([
    [
      { type: "implementation", repo, feature_slug: "alertes", subproject: "01" },
      { type: "IMPLEMENTATION", branch: "feat/alertes" },
    ],
    [
      { type: "finalize", repo, feature_slug: "alertes" },
      { type: "FINALIZE", branch: "feat/alertes" },
    ],
    [
      { type: "correction", repo, slug: "alerte-envoyee", refs: [] },
      { type: "CORRECTION", branch: "fix/alerte-envoyee" },
    ],
    [{ type: "audit", repo }, null],
  ])("derives the type and the branch of a run from its request (%o)", (request, target) => {
    const result = cardRunTargetOf(request)

    expect(result).toEqual(target)
  })
})
