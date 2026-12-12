import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({
  logger: { child: vi.fn(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() })) },
}))
vi.mock("@/lib/prisma", () => {
  const prisma = {
    weeklyReview: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  }
  prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => unknown) =>
    callback(prisma),
  )
  return { prisma }
})
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/queries/weekly-reviews", () => ({ findWeekCounterSources: vi.fn() }))
vi.mock("@/server/crm/weekly-reviews", async (orig) => {
  const actual = await orig<typeof import("@/server/crm/weekly-reviews")>()
  return {
    ...actual,
    deleteWeeklyReview: vi.fn(),
    updateWeeklyReview: vi.fn(actual.updateWeeklyReview),
  }
})

import { revalidatePath } from "next/cache"

import { getCurrentUser } from "@/lib/get-current-user"
import { weeklyReviewIdSchema } from "@/lib/ids"
import { constraintViolation } from "@/testing/matchers"
import { prisma } from "@/lib/prisma"
import { NONE_VALUE } from "@/lib/schemas/none-value"
import {
  deleteWeeklyReview as deleteWeeklyReviewRecord,
  updateWeeklyReview as updateWeeklyReviewRecord,
} from "@/server/crm/weekly-reviews"
import { findWeekCounterSources } from "@/server/queries/weekly-reviews"
import { fail, ok } from "@/server/result"

import {
  computeWeekCounters,
  createWeeklyReview,
  deleteWeeklyReview,
  updateWeeklyReview,
} from "./weekly-reviews"
import { initialWeeklyReviewFormState } from "./weekly-reviews.types"

const VERSION = "2026-01-01T00:00:00.000Z"

const BASE_FIELDS = {
  version: VERSION,
  closingFriday: "2026-09-11",
  connectionsSent: "18",
  connectionsAccepted: "9",
  messagesSent: "14",
  conversationsEngaged: "5",
  refusalsReceived: "1",
  meetingsBooked: "2",
  interviewsHeld: "1",
  activeLeads: "4",
  status: NONE_VALUE,
  motivation: NONE_VALUE,
  wins: "",
  blockers: "",
  nextWeekPlan: "",
  notes: "",
}

function buildFormData(overrides: Record<string, string> = {}): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries({ ...BASE_FIELDS, ...overrides })) {
    data.set(key, value)
  }
  return data
}

beforeEach(() => {
  vi.mocked(prisma.weeklyReview.create).mockResolvedValue({ id: "r1" } as never)
  vi.mocked(deleteWeeklyReviewRecord).mockResolvedValue(
    ok({ id: weeklyReviewIdSchema.parse("r1") }),
  )
  vi.mocked(prisma.weeklyReview.update).mockResolvedValue({ id: "r1" } as never)
  vi.mocked(prisma.weeklyReview.findUnique).mockResolvedValue({
    updatedAt: new Date(VERSION),
  } as never)
})

it.each([
  ["createWeeklyReview", () => createWeeklyReview(initialWeeklyReviewFormState, buildFormData())],
  [
    "updateWeeklyReview",
    () => updateWeeklyReview("r1", initialWeeklyReviewFormState, buildFormData()),
  ],
  ["deleteWeeklyReview", () => deleteWeeklyReview("r1")],
  ["computeWeekCounters", () => computeWeekCounters("2026-09-25")],
])("%s rejects a call without a session, before touching the database", async (_name, call) => {
  vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("UNAUTHORIZED"))

  const result = call()

  await expect(result).rejects.toThrow()
  expect(prisma.weeklyReview.create).not.toHaveBeenCalled()
  expect(prisma.weeklyReview.update).not.toHaveBeenCalled()
  expect(deleteWeeklyReviewRecord).not.toHaveBeenCalled()
  expect(findWeekCounterSources).not.toHaveBeenCalled()
})

describe("createWeeklyReview", () => {
  it("rejects a day that is not a Friday", async () => {
    const state = await createWeeklyReview(
      initialWeeklyReviewFormState,
      buildFormData({ closingFriday: "2026-09-10" }),
    )

    expect(state.errors.closingFriday).toEqual(["Choisissez un vendredi"])
    expect(prisma.weeklyReview.create).not.toHaveBeenCalled()
  })

  it("refuses a second review for the same week", async () => {
    vi.mocked(prisma.weeklyReview.create).mockRejectedValueOnce(
      constraintViolation("P2002", "WeeklyReview_closingFriday_key"),
    )

    const state = await createWeeklyReview(initialWeeklyReviewFormState, buildFormData())

    expect(state.message).toBe("review_week_exists")
    expect(state.errors.closingFriday).toEqual(["Une revue existe déjà pour cette semaine"])
  })

  it("rejects a malformed closing day without throwing", async () => {
    const state = await createWeeklyReview(
      initialWeeklyReviewFormState,
      buildFormData({ closingFriday: "30/10/2026" }),
    )

    expect(state.errors.closingFriday).toEqual(["Choisissez un vendredi"])
  })

  it("rejects a negative counter", async () => {
    const state = await createWeeklyReview(
      initialWeeklyReviewFormState,
      buildFormData({ messagesSent: "-1" }),
    )

    expect(state.errors.messagesSent).toEqual(["Un entier de 0 à 999"])
    expect(prisma.weeklyReview.create).not.toHaveBeenCalled()
  })
})

describe("updateWeeklyReview", () => {
  it("answers record_stale when the domain finds the review version changed", async () => {
    vi.mocked(updateWeeklyReviewRecord).mockResolvedValueOnce(fail({ code: "stale" }))

    const state = await updateWeeklyReview("r1", initialWeeklyReviewFormState, buildFormData())

    expect(state).toMatchObject({ ok: false, message: "record_stale" })
    expect(state.values?.closingFriday).toBe("2026-09-11")
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it.each([
    ["absent", undefined],
    ["malformed", "yesterday"],
  ])(
    "answers record_stale without calling the domain when the version is %s",
    async (_label, version) => {
      const formData = buildFormData()
      formData.delete("version")
      if (version !== undefined) formData.set("version", version)

      const state = await updateWeeklyReview("r1", initialWeeklyReviewFormState, formData)

      expect(state).toMatchObject({ ok: false, message: "record_stale" })
      expect(prisma.$transaction).not.toHaveBeenCalled()
    },
  )

  it("refuses a week already taken by another review", async () => {
    vi.mocked(prisma.weeklyReview.update).mockRejectedValueOnce(
      constraintViolation("P2002", "WeeklyReview_closingFriday_key"),
    )

    const state = await updateWeeklyReview("r1", initialWeeklyReviewFormState, buildFormData())

    expect(state.message).toBe("review_week_exists")
    expect(state.errors.closingFriday).toEqual(["Une revue existe déjà pour cette semaine"])
  })

  it("answers weekly_review_not_found when the review was deleted meanwhile", async () => {
    vi.mocked(prisma.weeklyReview.update).mockRejectedValueOnce({ code: "P2025" })
    vi.mocked(prisma.weeklyReview.count).mockResolvedValueOnce(0)

    const state = await updateWeeklyReview("r1", initialWeeklyReviewFormState, buildFormData())

    expect(state.message).toBe("weekly_review_not_found")
    expect(revalidatePath).toHaveBeenCalledWith("/admin/revues-hebdo", "layout")
  })

  it("answers weekly_review_not_found for an empty id, without writing, and invalidates the lists", async () => {
    const state = await updateWeeklyReview("", initialWeeklyReviewFormState, buildFormData())

    expect(state.message).toBe("weekly_review_not_found")
    expect(prisma.weeklyReview.update).not.toHaveBeenCalled()
    expect(revalidatePath).toHaveBeenCalledWith("/admin/revues-hebdo", "layout")
  })

  it("answers unknown_error on a P2025 while the review still exists", async () => {
    vi.mocked(prisma.weeklyReview.update).mockRejectedValueOnce({ code: "P2025" })
    vi.mocked(prisma.weeklyReview.count).mockResolvedValueOnce(1)

    const state = await updateWeeklyReview("r1", initialWeeklyReviewFormState, buildFormData())

    expect(state.message).toBe("unknown_error")
  })
})

describe("deleteWeeklyReview", () => {
  it("hands the review id to the domain and refreshes the lists", async () => {
    const state = await deleteWeeklyReview("r1")

    expect(deleteWeeklyReviewRecord).toHaveBeenCalledWith(weeklyReviewIdSchema.parse("r1"))
    expect(state).toEqual({ ok: true, errors: {}, message: null })
    expect(revalidatePath).toHaveBeenCalled()
  })

  it("treats a review already deleted elsewhere as deleted", async () => {
    vi.mocked(deleteWeeklyReviewRecord).mockResolvedValueOnce(fail({ code: "not_found" }))

    const state = await deleteWeeklyReview("r1")

    expect(state.ok).toBe(true)
    expect(revalidatePath).toHaveBeenCalled()
  })

  it("answers ok without calling the domain for an empty id", async () => {
    const state = await deleteWeeklyReview("")

    expect(state.ok).toBe(true)
    expect(deleteWeeklyReviewRecord).not.toHaveBeenCalled()
  })

  it("answers unknown_error without refreshing the lists when the domain throws", async () => {
    vi.mocked(deleteWeeklyReviewRecord).mockRejectedValueOnce(new Error("boom"))

    const state = await deleteWeeklyReview("r1")

    expect(state.message).toBe("unknown_error")
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
