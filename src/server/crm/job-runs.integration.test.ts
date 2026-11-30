import { beforeEach, describe, expect, it } from "vitest"

import { personIdSchema } from "@/lib/ids"
import { companyIdOf, prisma, resetDatabase, seedCompany, seedPerson } from "@/testing/prisma"

import {
  companyExists,
  jobRunOf,
  latestCompanyRunIds,
  latestRunIdOf,
  recordJobRun,
  type JobRunTarget,
} from "./job-runs"

async function companyTarget(overrides: Parameters<typeof seedCompany>[0] = {}) {
  const company = await seedCompany(overrides)
  return { kind: "company", companyId: companyIdOf(company) } as const satisfies JobRunTarget
}

beforeEach(async () => {
  await resetDatabase()
})

describe("companyExists", () => {
  it("tells a stored company from a deleted one", async () => {
    const { companyId } = await companyTarget()
    await prisma.company.delete({ where: { id: companyId } })
    const stored = await companyTarget()

    const found = await companyExists(stored.companyId)
    const gone = await companyExists(companyId)

    expect(found).toBe(true)
    expect(gone).toBe(false)
  })
})

describe("recordJobRun", () => {
  it("records a run id once when it is recorded twice", async () => {
    const target = await companyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    expect(await prisma.crmJobRun.count({ where: { runId: "run-1" } })).toBe(1)
  })
})

describe("latestRunIdOf", () => {
  it("returns the most recent run of a company for a job", async () => {
    const target = await companyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    await recordJobRun({ runId: "run-2", job: "ENRICH_COMPANY", target })

    const latest = await latestRunIdOf("ENRICH_COMPANY", target)

    expect(latest).toBe("run-2")
  })

  it("ignores the runs of another job", async () => {
    const target = await companyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    await recordJobRun({ runId: "run-2", job: "QUALIFY_LEAD", target })

    const latest = await latestRunIdOf("ENRICH_COMPANY", target)

    expect(latest).toBe("run-1")
  })

  it("returns the most recent run of a person", async () => {
    const person = await seedPerson()
    const target = { kind: "person", personId: personIdSchema.parse(person.id) } as const
    await recordJobRun({ runId: "run-1", job: "QUALIFY_LEAD", target })
    await recordJobRun({ runId: "run-2", job: "QUALIFY_LEAD", target })

    const latest = await latestRunIdOf("QUALIFY_LEAD", target)

    expect(latest).toBe("run-2")
  })

  it("returns the most recent run of a job tied to no record", async () => {
    await recordJobRun({ runId: "run-1", job: "DAILY_REVIEW", target: { kind: "page" } })
    await recordJobRun({ runId: "run-2", job: "DAILY_REVIEW", target: { kind: "page" } })

    const latest = await latestRunIdOf("DAILY_REVIEW", { kind: "page" })

    expect(latest).toBe("run-2")
  })

  it("returns null when the record has no run for the job", async () => {
    const target = await companyTarget()

    const latest = await latestRunIdOf("ENRICH_COMPANY", target)

    expect(latest).toBeNull()
  })
})

describe("latestCompanyRunIds", () => {
  it("returns one entry per company, the most recent run", async () => {
    const acme = await companyTarget()
    const globex = await companyTarget({ slug: "globex", name: "Globex" })
    await recordJobRun({ runId: "acme-1", job: "ENRICH_COMPANY", target: acme })
    await recordJobRun({ runId: "globex-1", job: "ENRICH_COMPANY", target: globex })
    await recordJobRun({ runId: "acme-2", job: "ENRICH_COMPANY", target: acme })
    await recordJobRun({ runId: "other-job", job: "QUALIFY_LEAD", target: globex })

    const latest = await latestCompanyRunIds("ENRICH_COMPANY")

    expect(latest).toEqual(
      new Map([
        [acme.companyId, "acme-2"],
        [globex.companyId, "globex-1"],
      ]),
    )
  })
})

describe("jobRunOf", () => {
  it.each([
    ["a company", () => companyTarget()],
    [
      "a person",
      async () =>
        ({
          kind: "person",
          personId: personIdSchema.parse((await seedPerson()).id),
        }) as const satisfies JobRunTarget,
    ],
    ["no record", () => Promise.resolve({ kind: "page" } as const satisfies JobRunTarget)],
  ])("returns the job and the target of a run tied to %s", async (_label, makeTarget) => {
    const target = await makeTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    const found = await jobRunOf("run-1")

    expect(found).toEqual({ job: "ENRICH_COMPANY", target })
  })

  it("returns null for an unknown run", async () => {
    const found = await jobRunOf("missing-run")

    expect(found).toBeNull()
  })
})

describe("company deletion", () => {
  it("deletes the runs of the company", async () => {
    const target = await companyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    await prisma.company.delete({ where: { id: target.companyId } })

    expect(await jobRunOf("run-1")).toBeNull()
  })
})
