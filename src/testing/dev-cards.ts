import type { FeatureCard } from "@/lib/dev/features"
import { devCardIdSchema, devProjectIdSchema } from "@/lib/ids"
import type { DevProjectFeaturesResponse } from "@/lib/schemas/dev-spec-session"
import type { DevCardRow } from "@/server/queries/dev-cards"
import type { DevProjectOption } from "@/server/queries/dev-projects"

/** Les features lues d'un dépôt, aucune ne portant encore de carte. */
export const featureListing = (...titles: string[]): DevProjectFeaturesResponse => ({
  ok: true,
  features: titles.map((title) => ({ title, hasCards: false })),
})

export const devProjectOption = (overrides: Partial<DevProjectOption> = {}): DevProjectOption => ({
  value: devProjectIdSchema.parse("d1"),
  label: "Agent de veille",
  hasRepo: true,
  hasSite: false,
  ...overrides,
})

export const featureCard = (overrides: Partial<FeatureCard> = {}): FeatureCard => ({
  id: devCardIdSchema.parse("c22"),
  number: 22,
  status: "PRET",
  subproject: "alertes/01-schema",
  specPullRequestState: null,
  ...overrides,
})

export const devCardRow = (overrides: Partial<DevCardRow> = {}): DevCardRow => ({
  id: devCardIdSchema.parse("c1"),
  number: 1,
  title: "Carte 1",
  type: "FEATURE",
  priority: "MOYENNE",
  status: "BACKLOG",
  origin: "ADMIN",
  subproject: null,
  specHref: null,
  planHref: null,
  sentryIssue: null,
  notes: null,
  project: {
    id: devProjectIdSchema.parse("d1"),
    name: "Agent de veille",
    repo: "acme/agent-veille",
  },
  run: null,
  tasks: null,
  session: null,
  specPullRequestState: null,
  launch: { kind: "none" },
  pullRequest: null,
  updatedAt: new Date("2027-01-04T09:00:00Z"),
  version: "2027-01-04T09:00:00.000Z",
  ...overrides,
})
