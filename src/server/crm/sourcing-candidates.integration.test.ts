import { beforeEach, describe, expect, it, vi } from "vitest"

import { sourcingCandidateIdSchema } from "@/lib/ids"
import {
  candidateIdOf,
  prisma,
  resetDatabase,
  seedSourcingCandidate,
  storedCandidate,
} from "@/testing/prisma"
import {
  findSourcingCandidateById,
  findSourcingCandidateSearchRows,
  findSourcingCandidatesPage,
} from "@/server/queries/sourcing-candidates"

import {
  createSourcingCandidate,
  triageSourcingCandidate,
  type SourcingCandidateData,
} from "./sourcing-candidates"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

const NOW = new Date("2026-11-27T10:00:00Z")
const EXPIRED = new Date("2025-05-26T12:00:00Z")
const FIRST_PAGE: Parameters<typeof findSourcingCandidatesPage>[0] = {
  where: {},
  orderBy: [{ createdAt: "desc" }],
  take: 20,
  skip: 0,
}

function candidateData(overrides: Partial<SourcingCandidateData> = {}): SourcingCandidateData {
  return {
    companyName: "Acme",
    title: "Mission freelance : agents IA",
    family: "OFFRE_MISSION",
    signalType: "OFFRE_POSTE",
    occurredOn: new Date("2026-10-27"),
    relevance: "HAUTE",
    zone: null,
    contactName: "Jane Doe",
    contactJobTitle: "CTO",
    matchReason: "Offre directe",
    sourceUrl: "https://jobs.example.com/offres/123",
    ...overrides,
  }
}

beforeEach(async () => {
  await resetDatabase(["SourcingCandidate"])
})

describe("createSourcingCandidate", () => {
  it("creates a candidate to triage", async () => {
    const result = await createSourcingCandidate(candidateData(), NOW)

    const stored = await prisma.sourcingCandidate.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      status: "A_TRIER",
      contactName: "Jane Doe",
      sourceUrl: "https://jobs.example.com/offres/123",
    })
  })

  it("returns already_seen with the status of the candidate that holds the source", async () => {
    const seen = await seedSourcingCandidate({ status: "ECARTE" })

    const result = await createSourcingCandidate(candidateData({ companyName: "Globex" }), NOW)

    expect(result).toEqual({
      ok: false,
      error: { code: "already_seen", id: seen.id, status: "ECARTE" },
    })
    expect(await prisma.sourcingCandidate.count()).toBe(1)
  })

  it("returns stale_signal for a signal already outdated at the creation", async () => {
    const result = await createSourcingCandidate(
      candidateData({ occurredOn: new Date("2026-04-20") }),
      NOW,
    )

    expect(result).toEqual({ ok: false, error: { code: "stale_signal" } })
    expect(await prisma.sourcingCandidate.count()).toBe(0)
  })

  it("accepts an old signal of a type without a freshness rule", async () => {
    const result = await createSourcingCandidate(
      candidateData({ signalType: "PIVOT", occurredOn: new Date("2024-11-27") }),
      NOW,
    )

    expect(result.ok).toBe(true)
    expect(await prisma.sourcingCandidate.count()).toBe(1)
  })

  it("creates the source again once its previous candidate expired", async () => {
    await seedSourcingCandidate({ createdAt: EXPIRED, status: "ECARTE" })

    const result = await createSourcingCandidate(candidateData(), NOW)

    expect(result.ok).toBe(true)
    expect(await prisma.sourcingCandidate.findFirstOrThrow()).toMatchObject({ status: "A_TRIER" })
    expect(await prisma.sourcingCandidate.count()).toBe(1)
  })

  it("deletes the expired candidates of any source", async () => {
    await seedSourcingCandidate({ createdAt: EXPIRED, sourceUrl: "https://jobs.example.com/old" })

    await createSourcingCandidate(candidateData(), NOW)

    expect(await prisma.sourcingCandidate.count()).toBe(1)
  })

  it("answers already_seen to one of two simultaneous creations of a source", async () => {
    const results = await Promise.all([
      createSourcingCandidate(candidateData(), NOW),
      createSourcingCandidate(candidateData(), NOW),
    ])

    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.find((result) => !result.ok)).toMatchObject({
      error: { code: "already_seen" },
    })
  })
})

describe("triageSourcingCandidate", () => {
  it.each(["GARDE", "ECARTE"] as const)(
    "moves a candidate to %s and clears its contact",
    async (status) => {
      const candidate = await seedSourcingCandidate()

      const result = await triageSourcingCandidate(candidateIdOf(candidate), status, NOW)

      expect(result.ok).toBe(true)
      expect(await storedCandidate(candidate.id)).toMatchObject({
        status,
        contactName: null,
        contactJobTitle: null,
        companyName: "Acme",
      })
    },
  )

  it("discards a kept candidate", async () => {
    const candidate = await seedSourcingCandidate({ status: "GARDE" })

    const result = await triageSourcingCandidate(candidateIdOf(candidate), "ECARTE", NOW)

    expect(result.ok).toBe(true)
    expect(await storedCandidate(candidate.id)).toMatchObject({ status: "ECARTE" })
  })

  it.each([
    ["ECARTE", "GARDE"],
    ["ECARTE", "ECARTE"],
    ["GARDE", "GARDE"],
  ] as const)("returns already_triaged when a %s candidate is triaged %s", async (from, to) => {
    const candidate = await seedSourcingCandidate({ status: from })

    const result = await triageSourcingCandidate(candidateIdOf(candidate), to, NOW)

    expect(result).toEqual({ ok: false, error: { code: "already_triaged", status: from } })
    expect(await storedCandidate(candidate.id)).toMatchObject({ status: from })
  })

  it("returns not_found for an unknown id", async () => {
    const result = await triageSourcingCandidate(
      sourcingCandidateIdSchema.parse("missing-candidate"),
      "GARDE",
      NOW,
    )

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("returns not_found for an expired candidate and deletes it", async () => {
    const expired = await seedSourcingCandidate({ createdAt: EXPIRED })

    const result = await triageSourcingCandidate(candidateIdOf(expired), "GARDE", NOW)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect(await prisma.sourcingCandidate.count()).toBe(0)
  })

  it("deletes the other expired candidates at a triage", async () => {
    await seedSourcingCandidate({ createdAt: EXPIRED, sourceUrl: "https://jobs.example.com/old" })
    const candidate = await seedSourcingCandidate()

    await triageSourcingCandidate(candidateIdOf(candidate), "GARDE", NOW)

    expect(await prisma.sourcingCandidate.count()).toBe(1)
  })
})

describe("reads", () => {
  it("ignore an expired candidate", async () => {
    const expired = await seedSourcingCandidate({ createdAt: EXPIRED })

    const page = await findSourcingCandidatesPage(FIRST_PAGE, NOW)

    expect(page).toEqual({ rows: [], total: 0 })
    expect(await findSourcingCandidateById(expired.id, NOW)).toBeNull()
    expect(await findSourcingCandidateSearchRows(NOW)).toEqual([])
  })

  it("returns a live candidate through the three reads", async () => {
    const live = await seedSourcingCandidate()

    const page = await findSourcingCandidatesPage(FIRST_PAGE, NOW)

    expect(page.total).toBe(1)
    expect(page.rows.map((row) => row.id)).toEqual([live.id])
    expect(await findSourcingCandidateById(live.id, NOW)).toMatchObject({ id: live.id })
    expect(await findSourcingCandidateSearchRows(NOW)).toEqual([
      {
        id: live.id,
        companyName: "Acme",
        title: "Mission freelance : agents IA",
        status: "A_TRIER",
      },
    ])
  })
})
