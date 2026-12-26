import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { accountingRateIdSchema } from "@/lib/ids"
import { accountingRateInputSchema, type AccountingRateInput } from "@/lib/schemas/accounting-rate"
import { checkViolation } from "@/testing/matchers"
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
  readPublisherRates,
  updateAccountingRate,
} from "./accounting-rates"

const MISSING_ID = accountingRateIdSchema.parse("missing")

function rateInput(overrides: Partial<AccountingRateInput> = {}): AccountingRateInput {
  return {
    validFrom: isoDayToDate("2027-01-01"),
    contributionRateBp: 2580,
    withAcre: false,
    taxProvisionRateBp: 1000,
    microCeilingCents: null,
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

describe("micro ceiling", () => {
  const typedRate = (microCeilingCents: string) =>
    accountingRateInputSchema.parse({
      validFrom: "2027-01-01",
      contributionRateBp: "25,8",
      withAcre: "false",
      taxProvisionRateBp: "10",
      microCeilingCents,
    })

  it("stores and reads back a micro ceiling with a rate", async () => {
    await seedPublisher()

    await createAccountingRate(typedRate("83600"))

    expect(await readPublisherRates()).toMatchObject([{ microCeilingCents: 8_360_000 }])
  })

  it("accepts a rate without a ceiling", async () => {
    await seedPublisher()

    await createAccountingRate(typedRate(""))

    expect(await readPublisherRates()).toMatchObject([{ microCeilingCents: null }])
  })

  it("clears a ceiling", async () => {
    const id = await seedAccountingRate({ microCeilingCents: 8_360_000 })

    await updateAccountingRate(id, typedRate(""))

    expect((await storedRate(id)).microCeilingCents).toBeNull()
  })

  it("rejects a ceiling that is not positive", async () => {
    await seedPublisher()

    const creation = createAccountingRate(rateInput({ microCeilingCents: 0 }))

    await expect(creation).rejects.toMatchObject(
      checkViolation("AccountingRate_microCeilingCents_check"),
    )
  })

  it("accepts a rate inserted without the column", async () => {
    const publisherId = await seedPublisher()

    await prisma.$executeRaw`
      INSERT INTO freelance."AccountingRate" (id, "validFrom", "contributionRateBp", "withAcre", "taxProvisionRateBp", "publisherId", "updatedAt")
      VALUES ('rate-sql', '2027-01-01', 2580, false, 1000, ${publisherId}, now())
    `

    expect(await readPublisherRates()).toMatchObject([{ microCeilingCents: null }])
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
