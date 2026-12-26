import { describe, expect, it } from "vitest"

import type { RepoSpecOut } from "@/generated/agent-os/types.gen"
import { devCardIdSchema } from "@/lib/ids"
import { featureOut, repoSpecOut } from "@/testing/agent-os-fixtures"
import { featureCard } from "@/testing/dev-cards"

import {
  compareFeatures,
  compareFeaturesByPhase,
  currentFeature,
  deliveredShare,
  featureHint,
  featureProgress,
  phaseCountLabel,
  phaseProgress,
  phaseRingLabel,
  repoFeaturesOf,
  splitTargetOf,
  subprojectsRingLabel,
  trackedFeaturesOf,
  type RepoFeature,
} from "./features"

const ALERTES = featureOut("Alertes", "alertes")

const delivered = (ref: string) => repoSpecOut(ref, { status: "implemented" })
const archived = (ref: string) => repoSpecOut(ref, { status: "archived" })

function alertesWith(...specs: RepoSpecOut[]): RepoFeature {
  const [feature] = repoFeaturesOf([ALERTES], specs)
  if (feature === undefined) throw new Error("no feature read")
  return feature
}

describe("repoFeaturesOf", () => {
  it("files the specs under their feature, referenced as a card would be", () => {
    const features = repoFeaturesOf(
      [featureOut("Tendances", "tendances", { section: "post_mvp", number: 3 })],
      [repoSpecOut("tendances/01-schema", { plan_path: "docs/plan.md" })],
    )

    expect(features).toEqual([
      {
        phase: "POST_MVP",
        number: 3,
        title: "Tendances",
        slug: "tendances",
        ownsSlug: true,
        specs: [
          {
            subproject: "tendances/01-schema",
            number: "01",
            title: "Spec schema",
            delivered: false,
            specPath: "docs/superpowers/specs/tendances/01-schema-design.md",
            planPath: "docs/plan.md",
          },
        ],
      },
    ])
  })

  it("names a sub-project without readable title by its slug", () => {
    const feature = alertesWith(repoSpecOut("alertes/01-schema", { title: null }))

    expect(feature.specs[0]?.title).toBe("schema")
  })

  it.each([
    {
      said: "does not count an archived spec",
      specs: [delivered("alertes/01-schema"), archived("alertes/02-envoi")],
      expected: { state: "LIVREE", done: 1, total: 1 },
    },
    {
      said: "keeps a feature whose specs are all archived to frame",
      specs: [archived("alertes/01-schema")],
      expected: { state: "A_CADRER", total: 0 },
    },
  ])("$said", ({ specs, expected }) => {
    const progress = featureProgress(alertesWith(...specs), [])

    expect(progress).toMatchObject(expected)
  })

  it("sets aside a folder no feature names", () => {
    const features = repoFeaturesOf([ALERTES], [repoSpecOut("correctifs-divers/01-logs")])

    expect(features).toMatchObject([
      { slug: "alertes", specs: [] },
      {
        phase: "SANS_FEATURE",
        number: null,
        title: "correctifs-divers",
        slug: "correctifs-divers",
        specs: [{ subproject: "correctifs-divers/01-logs" }],
      },
    ])
  })

  it("hides a folder without feature whose specs are all archived", () => {
    const features = repoFeaturesOf([], [archived("correctifs-divers/01-logs")])

    expect(features).toEqual([])
  })

  it("gives the specs to the first of two features with the same slug", () => {
    const features = repoFeaturesOf(
      [ALERTES, featureOut("Alertes", "alertes", { section: "post_mvp" })],
      [repoSpecOut("alertes/01-schema")],
    )

    expect(features.map(({ phase, specs }) => [phase, specs.length])).toEqual([
      ["MVP", 1],
      ["POST_MVP", 0],
    ])
  })
})

describe("featureProgress", () => {
  it.each([
    { spec: "implemented", status: "BACKLOG", state: "LIVRE" },
    { spec: "implemented", status: "EN_COURS", state: "LIVRE" },
    { spec: "approved", status: "EN_COURS", state: "EN_COURS" },
    { spec: "draft", status: "EN_REVUE", state: "EN_COURS" },
    { spec: null, status: "EN_COURS", state: "EN_COURS" },
    { spec: "approved", status: "PRET", state: "A_FAIRE" },
    { spec: "approved", status: "FAIT", state: "A_FAIRE" },
    { spec: "approved", status: null, state: "A_FAIRE" },
  ] as const)(
    "reads a sub-project of spec $spec and card $status as $state",
    ({ spec, status, state }) => {
      const feature = alertesWith(repoSpecOut("alertes/01-schema", { status: spec }))
      const cards = status === null ? [] : [featureCard({ status })]

      const progress = featureProgress(feature, cards)

      expect(progress.subprojects[0]).toMatchObject({
        state,
        card: status === null ? null : { id: "c22", number: 22, status },
      })
    },
  )

  it.each([
    { case: "without sub-project", specs: [], cards: [], state: "A_CADRER" },
    {
      case: "with every sub-project delivered",
      specs: [delivered("alertes/01-schema"), delivered("alertes/02-envoi")],
      cards: [],
      state: "LIVREE",
    },
    {
      case: "with one sub-project delivered",
      specs: [delivered("alertes/01-schema"), repoSpecOut("alertes/02-envoi")],
      cards: [],
      state: "EN_COURS",
    },
    {
      case: "with one sub-project in progress",
      specs: [repoSpecOut("alertes/01-schema"), repoSpecOut("alertes/02-envoi")],
      cards: [featureCard({ status: "EN_COURS" })],
      state: "EN_COURS",
    },
    {
      case: "with nothing started",
      specs: [repoSpecOut("alertes/01-schema"), repoSpecOut("alertes/02-envoi")],
      cards: [featureCard()],
      state: "CADREE",
    },
  ])("reads a feature $case as $state", ({ specs, cards, state }) => {
    const progress = featureProgress(alertesWith(...specs), cards)

    expect(progress.state).toBe(state)
  })

  it.each([
    {
      said: "takes the card under way among two on a sub-project",
      status: "EN_REVUE",
      taken: { id: "c23", number: 23, status: "EN_REVUE" },
    },
    {
      said: "takes the first of two cards on a sub-project when none is under way",
      status: "BACKLOG",
      taken: { id: "c22", number: 22, status: "PRET" },
    },
  ] as const)("$said", ({ status, taken }) => {
    const feature = alertesWith(repoSpecOut("alertes/01-schema"))
    const second = featureCard({ id: devCardIdSchema.parse("c23"), number: 23, status })

    const progress = featureProgress(feature, [featureCard(), second])

    expect(progress.subprojects[0]?.card).toEqual(taken)
  })

  it("names the sub-project in progress, then the first to do", () => {
    const feature = alertesWith(
      delivered("alertes/01-schema"),
      repoSpecOut("alertes/02-envoi"),
      repoSpecOut("alertes/03-ecran"),
    )
    const underWay = featureCard({ status: "EN_COURS", subproject: "alertes/03-ecran" })

    const started = featureProgress(feature, [underWay])
    const idle = featureProgress(feature, [])

    expect([started.next, idle.next]).toEqual(["03 · Spec ecran", "02 · Spec envoi"])
  })

  it("names none once delivered", () => {
    const progress = featureProgress(alertesWith(delivered("alertes/01-schema")), [])

    expect(progress.next).toBeNull()
  })

  it("counts the open cards of the feature, its spec not read yet", () => {
    const cards = [
      featureCard({ status: "BACKLOG" }),
      featureCard({ status: "EN_REVUE", subproject: "alertes/02-envoi" }),
      featureCard({ status: "FAIT", subproject: "alertes/03-ecran" }),
      featureCard({ subproject: "alertes-email/01-schema" }),
      featureCard({ subproject: null }),
    ]

    const progress = featureProgress(alertesWith(), cards)

    expect(progress.openCards).toBe(2)
  })

  it.each([
    { case: "an open pull request", specs: [], state: "OPEN", pending: true },
    { case: "a closed pull request", specs: [], state: "CLOSED", pending: false },
    { case: "a merged pull request", specs: [], state: "MERGED", pending: false },
    { case: "no pull request", specs: [], state: null, pending: false },
    {
      case: "a spec already counted",
      specs: [repoSpecOut("alertes/01-schema")],
      state: "OPEN",
      pending: false,
    },
  ] as const)("tells a split awaiting its merge: $case", ({ specs, state, pending }) => {
    const progress = featureProgress(alertesWith(...specs), [
      featureCard({ specPullRequestState: state }),
    ])

    expect(progress.splitPending).toBe(pending)
  })
})

describe("trackedFeaturesOf", () => {
  it("counts the cards of two features with the same slug on the first only", () => {
    const features = repoFeaturesOf(
      [ALERTES, featureOut("Alertes", "alertes", { section: "post_mvp" })],
      [],
    )

    const tracked = trackedFeaturesOf(features, [featureCard({ specPullRequestState: "OPEN" })])

    expect(tracked.map(({ progress }) => [progress.openCards, progress.splitPending])).toEqual([
      [1, true],
      [0, false],
    ])
  })
})

describe("splitTargetOf", () => {
  const features = repoFeaturesOf(
    [
      featureOut("Collecte", "collecte"),
      ALERTES,
      featureOut("Tendances", "tendances"),
      featureOut("Archives", "archives"),
    ],
    [repoSpecOut("collecte/01-schema")],
  )
  const splitting = featureCard({ subproject: "alertes/01-schema", specPullRequestState: "OPEN" })

  it("targets the first feature to frame whose split does not await its merge", () => {
    const target = splitTargetOf(trackedFeaturesOf(features, [splitting]))

    expect(target).toBe("Tendances")
  })

  it("never targets the second of two features with the same slug", () => {
    const homonyms = repoFeaturesOf(
      [ALERTES, featureOut("Alertes par courriel", "alertes", { section: "post_mvp" })],
      [repoSpecOut("alertes/01-schema")],
    )

    const target = splitTargetOf(trackedFeaturesOf(homonyms, []))

    expect(target).toBeNull()
  })

  it("targets none when every feature is framed", () => {
    const framed = features.filter(({ slug }) => slug === "collecte")

    const target = splitTargetOf(trackedFeaturesOf(framed, []))

    expect(target).toBeNull()
  })
})

describe("phaseProgress", () => {
  it("counts each phase apart, the folders without feature in neither", () => {
    const features = repoFeaturesOf(
      [
        ALERTES,
        featureOut("Collecte", "collecte", { number: 2 }),
        featureOut("Tendances", "tendances", { section: "post_mvp" }),
      ],
      [delivered("alertes/01-schema"), delivered("correctifs-divers/01-logs")],
    )

    const phases = phaseProgress(features)

    expect(phases).toEqual([
      { phase: "MVP", done: 1, total: 2 },
      { phase: "POST_MVP", done: 0, total: 1 },
      { phase: "SANS_FEATURE", done: 1, total: 1 },
    ])
  })

  it("gives no progress for a phase without feature", () => {
    const phases = phaseProgress([alertesWith()])

    expect(phases.map(({ phase }) => phase)).toEqual(["MVP"])
  })
})

describe("currentFeature", () => {
  const features = repoFeaturesOf(
    [featureOut("Collecte", "collecte"), ALERTES, featureOut("Tendances", "tendances")],
    [
      repoSpecOut("collecte/01-schema"),
      delivered("alertes/01-schema"),
      repoSpecOut("alertes/02-envoi"),
    ],
  )

  it.each([
    {
      case: "the feature in progress before a framed one",
      slugs: ["collecte", "alertes", "tendances"],
      slug: "alertes",
    },
    { case: "the framed one without any in progress", slugs: ["collecte"], slug: "collecte" },
    { case: "none when nothing is framed", slugs: ["tendances"], slug: undefined },
  ])("picks $case", ({ slugs, slug }) => {
    const current = currentFeature(
      trackedFeaturesOf(
        features.filter((one) => slugs.includes(one.slug)),
        [],
      ),
    )

    expect(current?.slug).toBe(slug)
  })
})

describe("compareFeatures", () => {
  it("sorts features by state, then by number", () => {
    const features = trackedFeaturesOf(
      repoFeaturesOf(
        [
          featureOut("Livrée", "livree", { number: 1 }),
          featureOut("À cadrer", "a-cadrer", { number: 2 }),
          featureOut("Cadrée", "cadree", { number: 4 }),
          featureOut("En cours", "en-cours", { number: 5 }),
          featureOut("Cadrée aussi", "cadree-aussi", { number: 3 }),
        ],
        [
          delivered("livree/01-schema"),
          repoSpecOut("cadree/01-schema"),
          repoSpecOut("cadree-aussi/01-schema"),
          delivered("en-cours/01-schema"),
          repoSpecOut("en-cours/02-envoi"),
        ],
      ),
      [],
    )

    const sorted = features.toSorted(compareFeatures)

    expect(sorted.map(({ slug }) => slug)).toEqual([
      "en-cours",
      "cadree-aussi",
      "cadree",
      "a-cadrer",
      "livree",
    ])
  })
})

describe("compareFeaturesByPhase", () => {
  it("sorts features by phase before their state", () => {
    const features = repoFeaturesOf(
      [
        featureOut("Tendances", "tendances", { section: "post_mvp" }),
        featureOut("Collecte", "collecte"),
      ],
      [repoSpecOut("tendances/01-schema"), repoSpecOut("correctifs-divers/01-logs")],
    )

    const sorted = trackedFeaturesOf(features, []).toSorted(compareFeaturesByPhase)

    expect(sorted.map(({ slug }) => slug)).toEqual(["collecte", "tendances", "correctifs-divers"])
  })
})

describe("deliveredShare", () => {
  it.each([
    {
      said: "counts the features of the brainstorm phases, leaving the specs without feature out",
      phases: [
        { phase: "MVP", done: 1, total: 2 },
        { phase: "POST_MVP", done: 0, total: 2 },
        { phase: "SANS_FEATURE", done: 3, total: 3 },
      ],
      expected: 0.25,
    },
    {
      said: "has no share without a phase of the brainstorm",
      phases: [{ phase: "SANS_FEATURE", done: 1, total: 1 }],
      expected: null,
    },
  ] as const)("$said", ({ phases, expected }) => {
    const share = deliveredShare(phases)

    expect(share).toBe(expected)
  })
})

describe("feature counters", () => {
  it.each([
    { done: 2, total: 3, label: "2 sur 3 livrées" },
    { done: 0, total: 1, label: "0 sur 1 livrée" },
  ])("counts the delivered features of a phase: $label", ({ done, total, label }) => {
    expect(phaseCountLabel({ done, total })).toBe(label)
  })

  it.each([
    { state: "EN_COURS", done: 1, total: 2, label: "1 sur 2 sub-projects livrés" },
    { state: "LIVREE", done: 1, total: 1, label: "1 sur 1 sub-project livré" },
    { state: "CADREE", done: 0, total: 4, label: "Cadrée, 4 sub-projects à lancer" },
    { state: "CADREE", done: 0, total: 1, label: "Cadrée, 1 sub-project à lancer" },
  ] as const)("says where a feature stands: $label", ({ state, done, total, label }) => {
    expect(featureHint({ state, done, total })).toBe(label)
  })

  it("names what each ring counts", () => {
    const labels = [
      subprojectsRingLabel({ done: 1, total: 2 }),
      phaseRingLabel({ phase: "MVP", done: 2, total: 3 }),
    ]

    expect(labels).toEqual(["Sub-projects livrés : 1 sur 2", "MVP : 2 sur 3 livrées"])
  })
})
