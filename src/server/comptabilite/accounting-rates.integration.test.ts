import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { accountingRateIdSchema } from "@/lib/ids"
import type { AccountingRateInput } from "@/lib/schemas/accounting-rate"
import {
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedPublisher,
  storedRecordVersion,
} from "@/testing/prisma"
import { ACCOUNTING_TEST_TABLES } from "@/testing/test-tables"

import {
  createAccountingRate,
  deleteAccountingRate,
  updateAccountingRate,
} from "./accounting-rates"

const MISSING_ID = accountingRateIdSchema.parse("missing")

function rateInput(overrides: Partial<AccountingRateInput> = {}): AccountingRateInput {
  return {
    validFrom: isoDayToDate("2027-01-01"),
    contributionRateBp: 2580,
    withAcre: false,
    taxProvisionRateBp: 1000,
    ...overrides,
  }
}

const storedRate = (id: string) => prisma.accountingRate.findUniqueOrThrow({ where: { id } })

beforeEach(() => resetDatabase(ACCOUNTING_TEST_TABLES))

describe("createAccountingRate", () => {
  it("creates a rate on the publisher", async () => {
    const publisherId = await seedPublisher()

    const result = await createAccountingRate(rateInput())

    const stored = await prisma.accountingRate.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored.publisherId).toBe(publisherId)
  })

  it("refuses a rate without a publisher", async () => {
    const result = await createAccountingRate(rateInput())

    expect(result).toEqual({ ok: false, error: { code: "publisher_not_found" } })
  })

  it("refuses a second rate on the same start date", async () => {
    await seedAccountingRate()

    const result = await createAccountingRate(rateInput())

    expect(result).toEqual({ ok: false, error: { code: "rate_date_taken" } })
  })
})

describe("updateAccountingRate", () => {
  it("updates only the patched fields at the current version", async () => {
    const id = await seedAccountingRate()
    const version = await storedRecordVersion(storedRate(id))

    const result = await updateAccountingRate(id, { contributionRateBp: 1300 }, version)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedRate(id)).toMatchObject({
      contributionRateBp: 1300,
      taxProvisionRateBp: 1000,
    })
  })

  it("refuses an update on a stale version", async () => {
    const id = await seedAccountingRate()
    const version = await storedRecordVersion(storedRate(id))
    await updateAccountingRate(id, { contributionRateBp: 1300 })

    const result = await updateAccountingRate(id, { contributionRateBp: 2000 }, version)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedRate(id)).contributionRateBp).toBe(1300)
  })

  it("refuses to move a rate onto the start date of another rate", async () => {
    await seedAccountingRate()
    const id = await seedAccountingRate({ validFrom: isoDayToDate("2028-01-01") })

    const result = await updateAccountingRate(id, { validFrom: isoDayToDate("2027-01-01") })

    expect(result).toEqual({ ok: false, error: { code: "rate_date_taken" } })
  })

  it("reports a missing rate without an expected version", async () => {
    const result = await updateAccountingRate(MISSING_ID, { contributionRateBp: 1300 })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteAccountingRate", () => {
  it("deletes a rate", async () => {
    const id = await seedAccountingRate()

    const result = await deleteAccountingRate(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.accountingRate.count()).toBe(0)
  })

  it("reports a rate already deleted", async () => {
    const id = await seedAccountingRate()
    await deleteAccountingRate(id)

    const result = await deleteAccountingRate(id)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
