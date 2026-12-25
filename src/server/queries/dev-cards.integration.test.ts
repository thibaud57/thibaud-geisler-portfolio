import { beforeEach, describe, expect, it } from "vitest"

import {
  resetDatabase,
  seedDevCard,
  seedDevProject,
  seedDevPullRequest,
  seedDevSpecSession,
} from "@/testing/prisma"

import { findDevCard } from "./dev-cards"

const REPO = "acme/agent-veille"
const PR_URL = "https://github.com/acme/agent-veille/pull/148"
const SUBPROJECT = "alertes/01-schema"
const onDevelop = (path: string) =>
  `https://github.com/${REPO}/blob/develop/docs/superpowers/${path}`
const ON_DEVELOP = {
  specHref: onDevelop("specs/alertes/01-schema-design.md"),
  planHref: onDevelop("plans/alertes/01-schema.md"),
}
const NO_LINK = { specHref: null, planHref: null }

beforeEach(async () => {
  await resetDatabase(["DevProject"])
})

describe("findDevCard, links to its spec and plan", () => {
  it.each([
    { state: "OPEN" as const, links: { specHref: PR_URL, planHref: PR_URL } },
    { state: "CLOSED" as const, links: { specHref: PR_URL, planHref: PR_URL } },
    { state: "MERGED" as const, links: ON_DEVELOP },
  ])(
    "follows the pull request of the session that wrote them: $state",
    async ({ state, links }) => {
      const projectId = await seedDevProject({ repo: REPO })
      const { id: pullRequestId } = await seedDevPullRequest({ projectId, state })
      const specSessionId = await seedDevSpecSession({ projectId, status: "DONE", pullRequestId })
      const cardId = await seedDevCard({ projectId, specSessionId, subproject: SUBPROJECT })

      const card = await findDevCard(cardId)

      expect(card).toMatchObject({ ...links, specPullRequestState: state })
    },
  )

  it.each([
    { case: "written outside any session", repo: REPO, subproject: SUBPROJECT, links: ON_DEVELOP },
    { case: "without a sub-project", repo: REPO, subproject: null, links: NO_LINK },
    { case: "without a repository", repo: null, subproject: SUBPROJECT, links: NO_LINK },
  ])("links a card $case", async ({ repo, subproject, links }) => {
    const projectId = await seedDevProject({ repo })
    const cardId = await seedDevCard({ projectId, subproject })

    const card = await findDevCard(cardId)

    expect(card).toMatchObject({ ...links, specPullRequestState: null })
  })
})
