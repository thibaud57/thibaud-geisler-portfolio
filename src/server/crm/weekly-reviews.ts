import "server-only"
import { revalidatePath } from "next/cache"

import { ADMIN_WEEKLY_REVIEWS_PATH } from "@/lib/admin/routes"
import { countWeek, weekBounds } from "@/lib/crm/review-counters"
import { REVIEW_COUNTER_KEYS, type ReviewCounts } from "@/lib/crm/weekly-reviews"
import { weeklyReviewIdSchema, type WeeklyReviewId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import { recordFromKeys } from "@/lib/record-from-keys"
import type { WeeklyReviewInput } from "@/lib/schemas/weekly-review"
import { isPrismaError, isRowGone, rowExists } from "@/lib/server-utils"
import { findWeekCounterSources } from "@/server/queries/weekly-reviews"

import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

// Un compteur absent est calculé par l'app à la création, comme le préremplissage de l'admin.
export type WeeklyReviewWriteData = Omit<WeeklyReviewInput, keyof ReviewCounts> &
  Partial<ReviewCounts>

// Un compteur absent n'est jamais recalculé.
export type WeeklyReviewPatch = Partial<WeeklyReviewInput>

export type WeeklyReviewWriteError = { code: "review_week_exists" } | { code: "not_found" }

export interface WrittenWeeklyReview {
  id: WeeklyReviewId
}

const toWritten = (row: { id: string }): WrittenWeeklyReview => ({
  id: weeklyReviewIdSchema.parse(row.id),
})

export function revalidateReviewLists(): void {
  revalidatePath(ADMIN_WEEKLY_REVIEWS_PATH, "layout")
}

// Compteurs de la semaine close à ce vendredi : source commune de la création et du préremplissage de l'admin.
export async function computeWeekCounts(closingFriday: Date, now: Date): Promise<ReviewCounts> {
  const bounds = weekBounds(closingFriday)
  return countWeek(await findWeekCounterSources(bounds, now), bounds, now)
}

async function countersOf(data: WeeklyReviewWriteData): Promise<Partial<ReviewCounts>> {
  if (REVIEW_COUNTER_KEYS.every((key) => data[key] !== undefined)) return {}

  const computed = await computeWeekCounts(data.closingFriday, new Date())
  return recordFromKeys(REVIEW_COUNTER_KEYS, (key) => data[key] ?? computed[key])
}

export async function createWeeklyReview(
  data: WeeklyReviewWriteData,
): Promise<DomainResult<WrittenWeeklyReview, WeeklyReviewWriteError>> {
  try {
    const created = await prisma.weeklyReview.create({
      data: { ...data, ...(await countersOf(data)) },
      select: { id: true },
    })
    return ok(toWritten(created))
  } catch (err) {
    if (isPrismaError(err, "P2002")) return fail({ code: "review_week_exists" })
    throw err
  }
}

export function updateWeeklyReview(
  id: WeeklyReviewId,
  patch: WeeklyReviewPatch,
): Promise<DomainResult<WrittenWeeklyReview, WeeklyReviewWriteError>>
export function updateWeeklyReview(
  id: WeeklyReviewId,
  patch: WeeklyReviewPatch,
  expectedVersion: string,
): Promise<DomainResult<WrittenWeeklyReview, WeeklyReviewWriteError | StaleError>>
export async function updateWeeklyReview(
  id: WeeklyReviewId,
  patch: WeeklyReviewPatch,
  expectedVersion?: string,
): Promise<DomainResult<WrittenWeeklyReview, WeeklyReviewWriteError | StaleError>> {
  try {
    return await prisma.$transaction(
      async (
        tx,
      ): Promise<DomainResult<WrittenWeeklyReview, WeeklyReviewWriteError | StaleError>> => {
        await lockRow(tx, "WeeklyReview", id)
        if (expectedVersion !== undefined) {
          const stored = await tx.weeklyReview.findUnique({
            where: { id },
            select: { updatedAt: true },
          })
          const version = checkRowVersion(stored, expectedVersion)
          if (!version.ok) return version
        }
        const updated = await tx.weeklyReview.update({
          where: { id },
          data: patch,
          select: { id: true },
        })
        return ok(toWritten(updated))
      },
    )
  } catch (err) {
    if (isPrismaError(err, "P2002")) return fail({ code: "review_week_exists" })
    if (await isRowGone(err, () => rowExists(prisma.weeklyReview, { id }))) {
      return fail({ code: "not_found" })
    }
    throw err
  }
}

export interface WeeklyReviewDeleteError {
  code: "not_found"
}

// Un seul DELETE : il attend le verrou d'une écriture en cours sur la ligne, aucune lecture préalable à protéger.
export async function deleteWeeklyReview(
  id: WeeklyReviewId,
): Promise<DomainResult<{ id: WeeklyReviewId }, WeeklyReviewDeleteError>> {
  const { count } = await prisma.weeklyReview.deleteMany({ where: { id } })
  return count === 0 ? fail({ code: "not_found" }) : ok({ id })
}
