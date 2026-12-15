import { beforeEach, describe, expect, it } from "vitest"

import { weeklyReviewIdSchema } from "@/lib/ids"
import { isoDayToDate } from "@/lib/date-time"
import {
  CLOSED_WEEK_COUNTS,
  CLOSED_WEEK_FRIDAY,
  prisma,
  rejectNextTransactionWrite,
  resetDatabase,
  reviewIdOf,
  seedClosedWeek,
  seedReview,
  storedRecordVersion,
  storedReview,
} from "@/testing/prisma"

import {
  createWeeklyReview,
  deleteWeeklyReview,
  updateWeeklyReview,
  type WeeklyReviewWriteData,
} from "./weekly-reviews"

const UNKNOWN_REVIEW = weeklyReviewIdSchema.parse("missing-review")

function reviewData(overrides: Partial<WeeklyReviewWriteData> = {}): WeeklyReviewWriteData {
  return {
    closingFriday: isoDayToDate(CLOSED_WEEK_FRIDAY),
    status: null,
    motivation: null,
    wins: null,
    blockers: null,
    nextWeekPlan: null,
    notes: null,
    ...overrides,
  }
}

const STORED_COUNTS = {
  connectionsSent: 5,
  connectionsAccepted: 4,
  messagesSent: 3,
  conversationsEngaged: 2,
  refusalsReceived: 1,
  meetingsBooked: 1,
  interviewsHeld: 6,
  activeLeads: 7,
}

const stored = (closingFriday: string, data: Partial<typeof STORED_COUNTS> = {}) => ({
  closingFriday: isoDayToDate(closingFriday),
  ...STORED_COUNTS,
  ...data,
})

beforeEach(async () => {
  await resetDatabase([
    "Interview",
    "Lead",
    "Opportunity",
    "Person",
    "ProspectingAction",
    "WeeklyReview",
  ])
})

describe("createWeeklyReview", () => {
  it("computes the eight counters when absent, like the admin prefill", async () => {
    await seedClosedWeek()

    const result = await createWeeklyReview(reviewData())

    const stored = await prisma.weeklyReview.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      closingFriday: isoDayToDate(CLOSED_WEEK_FRIDAY),
      ...CLOSED_WEEK_COUNTS,
    })
  })

  it("keeps provided counters and computes the others", async () => {
    await seedClosedWeek()

    await createWeeklyReview(reviewData({ connectionsSent: 9, activeLeads: 0 }))

    expect(await prisma.weeklyReview.findFirstOrThrow()).toMatchObject({
      ...CLOSED_WEEK_COUNTS,
      connectionsSent: 9,
      activeLeads: 0,
    })
  })

  it("stores the qualitative fields", async () => {
    const result = await createWeeklyReview(
      reviewData({
        ...STORED_COUNTS,
        status: "BONNE",
        motivation: "HAUTE",
        wins: "Deux réponses",
        blockers: "Peu de leads",
        nextWeekPlan: "Relancer Acme",
        notes: "RAS",
      }),
    )

    expect(result.ok).toBe(true)
    expect(await prisma.weeklyReview.findFirstOrThrow()).toMatchObject({
      status: "BONNE",
      motivation: "HAUTE",
      wins: "Deux réponses",
      blockers: "Peu de leads",
      nextWeekPlan: "Relancer Acme",
      notes: "RAS",
    })
  })

  it("rejects a second review for the same Friday", async () => {
    await seedReview(stored(CLOSED_WEEK_FRIDAY))

    const result = await createWeeklyReview(reviewData())

    expect(result).toEqual({ ok: false, error: { code: "review_week_exists" } })
    expect(await prisma.weeklyReview.count()).toBe(1)
  })
})

describe("updateWeeklyReview with an expected version", () => {
  const storedVersion = (id: string) => storedRecordVersion(storedReview(id))

  it("refuses an update after an agent wrote the wins without a version", async () => {
    const id = reviewIdOf(await seedReview(stored("2026-10-23")))
    const before = await storedVersion(id)
    await updateWeeklyReview(id, { wins: "Deux rendez-vous" })

    const result = await updateWeeklyReview(id, { blockers: "Aucun" }, before)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await storedReview(id)).toMatchObject({ wins: "Deux rendez-vous", blockers: null })
  })

  it("writes when the version is the current one", async () => {
    const id = reviewIdOf(await seedReview(stored("2026-10-23")))
    const current = await storedVersion(id)

    const result = await updateWeeklyReview(id, { blockers: "Aucun" }, current)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedReview(id)).toMatchObject({ blockers: "Aucun" })
  })
})

describe("updateWeeklyReview", () => {
  it("leaves counters unchanged on an update that omits them, even over a week with activity", async () => {
    await seedClosedWeek()
    const id = reviewIdOf(await seedReview(stored("2026-10-23")))

    const result = await updateWeeklyReview(id, {
      closingFriday: isoDayToDate(CLOSED_WEEK_FRIDAY),
      wins: "Une réponse",
    })

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedReview(id)).toMatchObject({ ...STORED_COUNTS, wins: "Une réponse" })
  })

  it("changes the sent fields only and clears a field with null", async () => {
    const id = reviewIdOf(await seedReview(stored("2026-10-23", { connectionsSent: 5 })))
    await prisma.weeklyReview.update({ where: { id }, data: { wins: "Ancien", notes: "Note" } })

    await updateWeeklyReview(id, { connectionsSent: 8, wins: null })

    expect(await storedReview(id)).toMatchObject({
      ...STORED_COUNTS,
      connectionsSent: 8,
      wins: null,
      notes: "Note",
    })
  })

  it("rejects moving a review onto a Friday already reviewed", async () => {
    await seedReview(stored(CLOSED_WEEK_FRIDAY))
    const id = reviewIdOf(await seedReview(stored("2026-10-23")))

    const result = await updateWeeklyReview(id, { closingFriday: isoDayToDate(CLOSED_WEEK_FRIDAY) })

    expect(result).toEqual({ ok: false, error: { code: "review_week_exists" } })
    expect((await storedReview(id)).closingFriday).toEqual(isoDayToDate("2026-10-23"))
  })

  it("reports a review that does not exist", async () => {
    const result = await updateWeeklyReview(UNKNOWN_REVIEW, { wins: "x" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("updateWeeklyReview when the write reports a missing record", () => {
  const P2025 = { code: "P2025" }

  function rejectNextUpdate() {
    rejectNextTransactionWrite("weeklyReview", P2025, "update")
  }

  it("rethrows the error when the review still exists", async () => {
    const id = reviewIdOf(await seedReview(stored("2026-10-23")))
    rejectNextUpdate()

    const result = updateWeeklyReview(id, { wins: "x" })

    await expect(result).rejects.toBe(P2025)
  })
})

describe("deleteWeeklyReview", () => {
  it("removes the review and keeps the others", async () => {
    const id = reviewIdOf(await seedReview(stored("2026-10-23")))
    const kept = await seedReview(stored("2026-10-30"))

    const result = await deleteWeeklyReview(id)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.weeklyReview.findMany({ select: { id: true } })).toEqual([{ id: kept.id }])
  })

  it("answers not_found on a second call", async () => {
    const id = reviewIdOf(await seedReview())
    await deleteWeeklyReview(id)

    const result = await deleteWeeklyReview(id)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
