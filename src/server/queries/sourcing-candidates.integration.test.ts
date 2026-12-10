import { beforeEach, describe, expect, it } from "vitest"

import { prisma, resetDatabase, seedUniqueSourcingCandidate } from "@/testing/prisma"

import { findSourcingViewCandidates } from "./sourcing-candidates"

const NOW = new Date("2026-11-27T10:00:00Z")
const FIRST_KEPT_DAY = new Date("2025-05-27T00:00:00Z")
const LAST_EXPIRED_INSTANT = new Date("2025-05-26T23:59:59Z")
const READABLE_RUN_AT = new Date("2026-10-29T10:00:00Z")
const PURGED_RUN_AT = new Date("2026-10-27T10:00:00Z")

const seedAdditionRun = (candidateId: string, createdAt: Date) =>
  prisma.crmJobRun.create({
    data: { runId: crypto.randomUUID(), job: "ADD_LEAD", candidateId, createdAt },
  })

beforeEach(async () => {
  await resetDatabase(["CrmJobRun", "SourcingCandidate"])
})

describe("findSourcingViewCandidates", () => {
  it("lists a candidate to triage with its freshness", async () => {
    const candidate = await seedUniqueSourcingCandidate()

    const view = await findSourcingViewCandidates(NOW)

    expect(view).toMatchObject([{ id: candidate.id, status: "A_TRIER", freshness: "RECENT" }])
  })

  it("leaves out a discarded candidate, even with a readable run", async () => {
    const discarded = await seedUniqueSourcingCandidate({ status: "ECARTE" })
    await seedAdditionRun(discarded.id, READABLE_RUN_AT)

    const view = await findSourcingViewCandidates(NOW)

    expect(view).toEqual([])
  })

  it("lists a kept candidate while the run of its addition is still readable", async () => {
    const kept = await seedUniqueSourcingCandidate({ status: "GARDE" })
    await seedAdditionRun(kept.id, READABLE_RUN_AT)

    const view = await findSourcingViewCandidates(NOW)

    expect(view).toMatchObject([{ id: kept.id, status: "GARDE" }])
  })

  it("leaves out a kept candidate without any run", async () => {
    await seedUniqueSourcingCandidate({ status: "GARDE" })

    const view = await findSourcingViewCandidates(NOW)

    expect(view).toEqual([])
  })

  it("leaves out a kept candidate whose run is past the run retention", async () => {
    const kept = await seedUniqueSourcingCandidate({ status: "GARDE" })
    await seedAdditionRun(kept.id, PURGED_RUN_AT)

    const view = await findSourcingViewCandidates(NOW)

    expect(view).toEqual([])
  })

  it("keeps a candidate spotted on the first kept day and leaves out the one spotted just before", async () => {
    const atCutoff = await seedUniqueSourcingCandidate({ createdAt: FIRST_KEPT_DAY })
    await seedUniqueSourcingCandidate({ createdAt: LAST_EXPIRED_INSTANT })

    const view = await findSourcingViewCandidates(NOW)

    expect(view.map((candidate) => candidate.id)).toEqual([atCutoff.id])
  })
})
