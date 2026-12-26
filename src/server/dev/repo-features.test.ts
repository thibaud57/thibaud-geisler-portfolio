import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))
vi.mock("@/server/agent-os/client", () => ({ listFeatures: vi.fn(), listRepoSpecs: vi.fn() }))

import { logger } from "@/lib/logger"
import { listFeatures, listRepoSpecs } from "@/server/agent-os/client"
import { ok } from "@/server/result"
import { featureOut, rejected, repoSpecOut, unreachable } from "@/testing/agent-os-fixtures"
import { featureCard } from "@/testing/dev-cards"

import { forgetRepoFeatures, readRepoFeatures, readTrackedFeatures } from "./repo-features"

const REPO = "acme/Agent-Veille"
const OTHER_REPO = "acme/tri-factures"
const HOUR = 60 * 60_000

const specsRead = (...refs: string[]) => ok(refs.map((ref) => repoSpecOut(ref)))

/** La prochaine lecture des specs ne répond que quand le test le décide. */
function holdSpecs() {
  const answer = Promise.withResolvers<Awaited<ReturnType<typeof listRepoSpecs>>>()
  vi.mocked(listRepoSpecs).mockReturnValueOnce(answer.promise)
  return answer
}

beforeEach(() => {
  // Le magasin vit autant que le process : chaque test repart sans lecture gardée.
  forgetRepoFeatures(REPO)
  forgetRepoFeatures(OTHER_REPO)
  vi.mocked(listFeatures).mockResolvedValue(ok([featureOut("Alertes", "alertes")]))
  vi.mocked(listRepoSpecs).mockResolvedValue(specsRead("alertes/01-schema"))
})

afterEach(() => {
  vi.useRealTimers()
})

describe("readRepoFeatures", () => {
  it("crosses the brainstorm with the specs", async () => {
    const read = await readRepoFeatures(REPO)

    expect(read).toMatchObject([
      { phase: "MVP", slug: "alertes", specs: [{ subproject: "alertes/01-schema" }] },
    ])
    expect(listFeatures).toHaveBeenCalledWith(REPO)
    expect(listRepoSpecs).toHaveBeenCalledWith(REPO)
  })

  it("reads the specs alone without brainstorm", async () => {
    vi.mocked(listFeatures).mockResolvedValue(rejected("brainstorm_not_found", 404))

    const read = await readRepoFeatures(REPO)

    expect(read).toMatchObject([{ phase: "SANS_FEATURE", slug: "alertes" }])
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it.each([
    {
      case: "an archived repository",
      features: rejected("repo_not_piloted", 409),
      specs: rejected("repo_not_piloted", 409),
    },
    { case: "agent-os unreachable", features: unreachable(), specs: unreachable() },
    { case: "the brainstorm unread", features: unreachable(), specs: ok([]) },
    {
      case: "the specs unread",
      features: ok([]),
      specs: rejected("github_unavailable", 503),
    },
  ])(
    "reports an archived or unreachable repository as unavailable, never kept: $case",
    async ({ features, specs }) => {
      vi.mocked(listFeatures).mockResolvedValue(features)
      vi.mocked(listRepoSpecs).mockResolvedValue(specs)

      const read = await readRepoFeatures(REPO)
      await readRepoFeatures(REPO)

      expect(read).toBeNull()
      expect(listRepoSpecs).toHaveBeenCalledTimes(2)
      expect(logger.warn).toHaveBeenCalled()
    },
  )
})

describe("readRepoFeatures, what it keeps", () => {
  it.each([
    { case: "within the hour", elapsed: HOUR - 1, reads: 1 },
    { case: "after an hour", elapsed: HOUR, reads: 2 },
  ])("reads agent-os $reads time(s) for a second call $case", async ({ elapsed, reads }) => {
    vi.useFakeTimers({ toFake: ["Date"] })
    await readRepoFeatures(REPO)
    vi.advanceTimersByTime(elapsed)

    await readRepoFeatures(REPO)

    expect(listFeatures).toHaveBeenCalledTimes(reads)
    expect(listRepoSpecs).toHaveBeenCalledTimes(reads)
  })

  it("counts the hour from the answer, not from the call", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const specs = holdSpecs()
    const slow = readRepoFeatures(REPO)
    vi.advanceTimersByTime(HOUR)
    specs.resolve(specsRead("alertes/01-schema"))
    await slow
    vi.advanceTimersByTime(HOUR - 1)

    await readRepoFeatures(REPO)

    expect(listRepoSpecs).toHaveBeenCalledTimes(1)
  })

  it("shares a single read between simultaneous callers", async () => {
    const specs = holdSpecs()

    const both = Promise.all([readRepoFeatures(REPO), readRepoFeatures(REPO)])
    specs.resolve(specsRead("alertes/01-schema"))
    const [page, list] = await both

    expect(page).toBe(list)
    expect(listRepoSpecs).toHaveBeenCalledTimes(1)
  })

  it("reads again after a read that threw", async () => {
    vi.mocked(listRepoSpecs).mockRejectedValueOnce(new TypeError("programming error"))

    await expect(readRepoFeatures(REPO)).rejects.toThrow("programming error")
    const read = await readRepoFeatures(REPO)

    expect(read).not.toBeNull()
  })

  it("reads again once forgotten", async () => {
    await readRepoFeatures(REPO)
    forgetRepoFeatures(REPO)

    await readRepoFeatures(REPO)

    expect(listRepoSpecs).toHaveBeenCalledTimes(2)
  })

  it("does not keep the result of a read forgotten while it ran", async () => {
    const stale = holdSpecs()
    const before = readRepoFeatures(REPO)
    forgetRepoFeatures(REPO)
    vi.mocked(listRepoSpecs).mockResolvedValue(specsRead("alertes/02-envoi"))
    await readRepoFeatures(REPO)
    stale.resolve(specsRead("alertes/01-schema"))
    await before

    const read = await readRepoFeatures(REPO)

    expect(read).toMatchObject([{ specs: [{ subproject: "alertes/02-envoi" }] }])
    expect(listRepoSpecs).toHaveBeenCalledTimes(2)
  })

  it("keeps each repository its own features", async () => {
    vi.mocked(listRepoSpecs).mockImplementation((repo) =>
      Promise.resolve(specsRead(repo === REPO ? "alertes/01-schema" : "alertes/02-envoi")),
    )
    await readRepoFeatures(REPO)
    await readRepoFeatures(OTHER_REPO)

    const reads = [await readRepoFeatures(REPO), await readRepoFeatures(OTHER_REPO)]

    expect(reads).toMatchObject([
      [{ specs: [{ subproject: "alertes/01-schema" }] }],
      [{ specs: [{ subproject: "alertes/02-envoi" }] }],
    ])
    expect(listRepoSpecs).toHaveBeenCalledTimes(2)
  })

  it("ignores the case of the repository name", async () => {
    await readRepoFeatures(REPO)
    await readRepoFeatures(REPO.toLowerCase())
    forgetRepoFeatures(REPO.toUpperCase())

    await readRepoFeatures(REPO)

    expect(listRepoSpecs).toHaveBeenCalledTimes(2)
  })
})

describe("readTrackedFeatures", () => {
  const card = featureCard({ status: "EN_COURS" })

  it("follows the features of the repository with the cards of the project", async () => {
    const features = await readTrackedFeatures(REPO, Promise.resolve([card]))

    expect(features).toMatchObject([{ slug: "alertes", progress: { state: "EN_COURS" } }])
  })

  it("has no feature to give when the repository cannot be read", async () => {
    vi.mocked(listRepoSpecs).mockResolvedValue(unreachable())

    const features = await readTrackedFeatures(REPO, [card])

    expect(features).toBeNull()
  })
})
