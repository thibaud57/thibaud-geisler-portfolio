import { DeleteObjectCommand } from "@aws-sdk/client-s3"
import { setTimeout as sleep } from "node:timers/promises"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))

import { isoDayToDate } from "@/lib/date-time"
import {
  activityReportIdSchema,
  personIdSchema,
  type CompanyId,
  type MissionPhaseId,
  type PersonId,
} from "@/lib/ids"
import { logger } from "@/lib/logger"
import { adminR2 } from "@/lib/r2"
import type { ActivityReportInput } from "@/lib/schemas/activity-report"
import { lockRow } from "@/server/record-version"
import {
  companyIdOf,
  OPTED_OUT_AT,
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedActivityReportDocument,
  seedCompany,
  seedMissionPhase,
  seedPerson,
  storedRecordVersion,
} from "@/testing/prisma"

import {
  createActivityReport,
  deleteActivityReport,
  detachPersonFromUnsentReports,
  replaceActivityReportSection,
  setActivityReportRecipients,
  updateActivityReport,
} from "./activity-reports"

function reportInput(
  phaseId: MissionPhaseId,
  overrides: Partial<ActivityReportInput> = {},
): ActivityReportInput {
  return {
    month: isoDayToDate("2027-01-01"),
    phaseId,
    workedDays: 19.5,
    sentAt: null,
    content: null,
    ...overrides,
  }
}

const storedReport = (id: string) => prisma.activityReport.findUniqueOrThrow({ where: { id } })

const storedVersion = (id: string) => storedRecordVersion(storedReport(id))

async function recipientIdsOf(reportId: string): Promise<string[]> {
  const report = await prisma.activityReport.findUniqueOrThrow({
    where: { id: reportId },
    select: { recipients: { select: { id: true }, orderBy: { id: "asc" } } },
  })
  return report.recipients.map(({ id }) => id)
}

const sortedIds = (...ids: string[]) => [...ids].sort()

async function seedContact(companyId: CompanyId, name: string): Promise<PersonId> {
  const person = await seedPerson({ name, companyId }, { lead: false, contact: true })
  return personIdSchema.parse(person.id)
}

// Acme cliente, Globex intermédiaire et cocontractant, Initech étrangère à la mission.
async function seedMission(status: "ACCEPTEE" | "PROPOSEE" = "ACCEPTEE") {
  const acme = await seedCompany()
  const globex = await seedCompany({ slug: "globex", name: "Globex" })
  const initech = await seedCompany({ slug: "initech", name: "Initech" })
  const contractorId = companyIdOf(globex)
  const opportunityId = await seedAcceptedOpportunity({
    status,
    clientId: acme.id,
    intermediaryId: globex.id,
  })
  const phaseId = await seedMissionPhase(opportunityId, contractorId)
  return {
    opportunityId,
    phaseId,
    contractorId,
    acmeContact: await seedContact(companyIdOf(acme), "Jane Doe"),
    globexContact: await seedContact(contractorId, "John Roe"),
    outsider: await seedContact(companyIdOf(initech), "Alex Martin"),
  }
}

async function connectRecipients(reportId: string, ...personIds: PersonId[]) {
  await prisma.activityReport.update({
    where: { id: reportId },
    data: { recipients: { connect: personIds.map((id) => ({ id })) } },
  })
}

const deletedKeys = () =>
  vi
    .mocked(adminR2.send)
    .mock.calls.flatMap(([command]) =>
      command instanceof DeleteObjectCommand ? [command.input.Key] : [],
    )

beforeEach(async () => {
  await resetDatabase()
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
  vi.mocked(logger.warn).mockReset()
})

describe("createActivityReport", () => {
  it("creates the January report on the phase covering it", async () => {
    const { opportunityId, phaseId } = await seedMission()

    const result = await createActivityReport(opportunityId, reportInput(phaseId))

    const stored = await prisma.activityReport.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      opportunityId,
      phaseId,
      month: isoDayToDate("2027-01-01"),
      workedDays: 19.5,
    })
  })

  it("refuses a report on a non accepted opportunity", async () => {
    const { opportunityId, phaseId } = await seedMission("PROPOSEE")

    const result = await createActivityReport(opportunityId, reportInput(phaseId))

    expect(result).toEqual({ ok: false, error: { code: "opportunity_not_accepted" } })
  })

  it("refuses a second report for the same month", async () => {
    const { opportunityId, phaseId } = await seedMission()
    await seedActivityReport(opportunityId, phaseId)

    const result = await createActivityReport(opportunityId, reportInput(phaseId))

    expect(result).toEqual({ ok: false, error: { code: "month_taken" } })
    expect(await prisma.activityReport.count()).toBe(1)
  })

  it("refuses a phase of another mission", async () => {
    const { opportunityId, contractorId } = await seedMission()
    const otherOpportunity = await seedAcceptedOpportunity({ title: "Autre mission" })
    const foreignPhase = await seedMissionPhase(otherOpportunity, contractorId)

    const result = await createActivityReport(opportunityId, reportInput(foreignPhase))

    expect(result).toEqual({ ok: false, error: { code: "phase_not_in_mission" } })
  })

  it("refuses a phase that does not cover the month", async () => {
    const { opportunityId, phaseId } = await seedMission()

    const result = await createActivityReport(
      opportunityId,
      reportInput(phaseId, { month: isoDayToDate("2027-06-01") }),
    )

    expect(result).toEqual({ ok: false, error: { code: "phase_outside_month" } })
  })

  it("carries recipients over from the previous report", async () => {
    const { opportunityId, phaseId, acmeContact, globexContact } = await seedMission()
    const january = await seedActivityReport(opportunityId, phaseId)
    await connectRecipients(january, acmeContact, globexContact)

    const result = await createActivityReport(
      opportunityId,
      reportInput(phaseId, { month: isoDayToDate("2027-02-01") }),
    )

    expect(result.ok && (await recipientIdsOf(result.value.id))).toEqual(
      sortedIds(acmeContact, globexContact),
    )
  })

  it("does not carry over a person who opted out since", async () => {
    const { opportunityId, phaseId, acmeContact, globexContact } = await seedMission()
    const january = await seedActivityReport(opportunityId, phaseId)
    await connectRecipients(january, acmeContact, globexContact)
    await prisma.person.update({ where: { id: globexContact }, data: { optedOutAt: OPTED_OUT_AT } })

    const result = await createActivityReport(
      opportunityId,
      reportInput(phaseId, { month: isoDayToDate("2027-02-01") }),
    )

    expect(result.ok && (await recipientIdsOf(result.value.id))).toEqual([acmeContact])
  })

  it("writes the listed recipients with the report", async () => {
    const { opportunityId, phaseId, acmeContact } = await seedMission()

    const result = await createActivityReport(opportunityId, reportInput(phaseId), [acmeContact])

    expect(result.ok && (await recipientIdsOf(result.value.id))).toEqual([acmeContact])
  })

  it("refuses a recipient outside the mission companies", async () => {
    const { opportunityId, phaseId, outsider } = await seedMission()

    const result = await createActivityReport(opportunityId, reportInput(phaseId), [outsider])

    expect(result).toEqual({ ok: false, error: { code: "recipient_not_candidate" } })
    expect(await prisma.activityReport.count()).toBe(0)
  })

  it("refuses a lead without the contact role as recipient", async () => {
    const { opportunityId, phaseId, contractorId } = await seedMission()
    const lead = await seedPerson({ name: "Mary Major", companyId: contractorId })

    const result = await createActivityReport(opportunityId, reportInput(phaseId), [
      personIdSchema.parse(lead.id),
    ])

    expect(result).toEqual({ ok: false, error: { code: "recipient_not_candidate" } })
  })

  it("accepts a person holding the contact role next to the lead role", async () => {
    const { opportunityId, phaseId, contractorId } = await seedMission()
    const both = await seedPerson(
      { name: "Mary Major", companyId: contractorId },
      { lead: true, contact: true },
    )
    const bothId = personIdSchema.parse(both.id)

    const result = await createActivityReport(opportunityId, reportInput(phaseId), [bothId])

    expect(result.ok && (await recipientIdsOf(result.value.id))).toEqual([bothId])
  })

  it("does not carry over a recipient who lost the contact role", async () => {
    const { opportunityId, phaseId, acmeContact, globexContact } = await seedMission()
    const january = await seedActivityReport(opportunityId, phaseId)
    await connectRecipients(january, acmeContact, globexContact)
    await prisma.contact.delete({ where: { personId: globexContact } })

    const result = await createActivityReport(
      opportunityId,
      reportInput(phaseId, { month: isoDayToDate("2027-02-01") }),
    )

    expect(result.ok && (await recipientIdsOf(result.value.id))).toEqual([acmeContact])
  })
})

describe("updateActivityReport", () => {
  it("saves the report with its recipients in one write", async () => {
    const { opportunityId, phaseId, acmeContact } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)

    const result = await updateActivityReport(reportId, { workedDays: 20 }, undefined, [
      acmeContact,
    ])

    expect(result).toEqual({ ok: true, value: { id: reportId } })
    expect((await storedReport(reportId)).workedDays).toBe(20)
    expect(await recipientIdsOf(reportId)).toEqual([acmeContact])
  })

  it("keeps the recipients when none is given", async () => {
    const { opportunityId, phaseId, acmeContact } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await connectRecipients(reportId, acmeContact)

    await updateActivityReport(reportId, { workedDays: 20 })

    expect(await recipientIdsOf(reportId)).toEqual([acmeContact])
  })

  it("writes nothing when a listed recipient is not a candidate", async () => {
    const { opportunityId, phaseId, acmeContact, outsider } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)

    const result = await updateActivityReport(reportId, { workedDays: 20 }, undefined, [
      acmeContact,
      outsider,
    ])

    expect(result).toEqual({ ok: false, error: { code: "recipient_not_candidate" } })
    expect((await storedReport(reportId)).workedDays).toBe(19.5)
    expect(await recipientIdsOf(reportId)).toEqual([])
  })

  it("keeps a recipient who is no longer a candidate when the list is sent back unchanged", async () => {
    const { opportunityId, phaseId, acmeContact, globexContact } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await connectRecipients(reportId, acmeContact, globexContact)
    await prisma.person.update({ where: { id: globexContact }, data: { optedOutAt: OPTED_OUT_AT } })

    const result = await updateActivityReport(reportId, { workedDays: 20 }, undefined, [
      acmeContact,
      globexContact,
    ])

    expect(result).toEqual({ ok: true, value: { id: reportId } })
    expect((await storedReport(reportId)).workedDays).toBe(20)
    expect(await recipientIdsOf(reportId)).toEqual(sortedIds(acmeContact, globexContact))
  })

  it("refuses an added non candidate next to a kept former candidate", async () => {
    const { opportunityId, phaseId, acmeContact, globexContact, outsider } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await connectRecipients(reportId, acmeContact, globexContact)
    await prisma.person.update({ where: { id: globexContact }, data: { optedOutAt: OPTED_OUT_AT } })

    const result = await updateActivityReport(reportId, { workedDays: 20 }, undefined, [
      acmeContact,
      globexContact,
      outsider,
    ])

    expect(result).toEqual({ ok: false, error: { code: "recipient_not_candidate" } })
    expect(await recipientIdsOf(reportId)).toEqual(sortedIds(acmeContact, globexContact))
  })

  it("refuses a month the phase does not cover", async () => {
    const { opportunityId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)

    const result = await updateActivityReport(reportId, { month: isoDayToDate("2027-06-01") })

    expect(result).toEqual({ ok: false, error: { code: "phase_outside_month" } })
    expect((await storedReport(reportId)).month).toEqual(isoDayToDate("2027-01-01"))
  })

  it("refuses a move to a month already reported", async () => {
    const { opportunityId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await seedActivityReport(opportunityId, phaseId, { month: isoDayToDate("2027-02-01") })

    const result = await updateActivityReport(reportId, { month: isoDayToDate("2027-02-01") })

    expect(result).toEqual({ ok: false, error: { code: "month_taken" } })
  })

  it("refuses a stale version", async () => {
    const { opportunityId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    const opened = await storedVersion(reportId)
    await updateActivityReport(reportId, { workedDays: 18 })

    const result = await updateActivityReport(reportId, { workedDays: 20 }, opened)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedReport(reportId)).workedDays).toBe(18)
  })
})

describe("setActivityReportRecipients", () => {
  it("replaces the recipients", async () => {
    const { opportunityId, phaseId, acmeContact, globexContact } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await connectRecipients(reportId, acmeContact)

    const result = await setActivityReportRecipients(reportId, [globexContact])

    expect(result).toEqual({ ok: true, value: true })
    expect(await recipientIdsOf(reportId)).toEqual([globexContact])
  })

  it("moves the report version so a form opened before is stale", async () => {
    const { opportunityId, phaseId, acmeContact } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    const opened = await storedVersion(reportId)
    await setActivityReportRecipients(reportId, [acmeContact])

    const result = await updateActivityReport(reportId, { workedDays: 20 }, opened)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await recipientIdsOf(reportId)).toEqual([acmeContact])
  })

  it("refuses a recipient outside the mission companies and keeps the list", async () => {
    const { opportunityId, phaseId, acmeContact, outsider } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await connectRecipients(reportId, acmeContact)

    const result = await setActivityReportRecipients(reportId, [outsider])

    expect(result).toEqual({ ok: false, error: { code: "recipient_not_candidate" } })
    expect(await recipientIdsOf(reportId)).toEqual([acmeContact])
  })
})

describe("detachPersonFromUnsentReports", () => {
  const detach = (personId: PersonId) =>
    prisma.$transaction((tx) => detachPersonFromUnsentReports(tx, personId))

  it("removes the person from an unsent report and moves its version", async () => {
    const { opportunityId, phaseId, acmeContact, globexContact } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await connectRecipients(reportId, acmeContact, globexContact)
    const before = await storedVersion(reportId)

    await detach(globexContact)

    expect(await recipientIdsOf(reportId)).toEqual([acmeContact])
    expect(await storedVersion(reportId)).not.toBe(before)
  })

  it("keeps the list of a report already sent", async () => {
    const { opportunityId, phaseId, acmeContact, globexContact } = await seedMission()
    const sentId = await seedActivityReport(opportunityId, phaseId, {
      sentAt: isoDayToDate("2027-02-03"),
    })
    const unsentId = await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-02-01"),
    })
    await connectRecipients(sentId, acmeContact, globexContact)
    await connectRecipients(unsentId, acmeContact, globexContact)

    await detach(globexContact)

    expect(await recipientIdsOf(sentId)).toEqual(sortedIds(acmeContact, globexContact))
    expect(await recipientIdsOf(unsentId)).toEqual([acmeContact])
  })
})

describe("deleteActivityReport", () => {
  it("deletes the report with its documents and their objects", async () => {
    const { opportunityId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await seedActivityReportDocument(reportId, null, { toolName: "Timesheet" })
    await seedActivityReportDocument(reportId, null, { toolName: "Jira" })
    const keys = (await prisma.activityReportDocument.findMany()).map(({ fileKey }) => fileKey)

    const result = await deleteActivityReport(reportId)

    expect(result).toEqual({
      ok: true,
      value: { removedFiles: expect.arrayContaining(keys) as unknown },
    })
    expect(await prisma.activityReport.count()).toBe(0)
    expect(await prisma.activityReportDocument.count()).toBe(0)
    expect(deletedKeys().sort()).toEqual(keys.sort())
  })

  it("logs an orphan object when R2 refuses the delete", async () => {
    const { opportunityId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await seedActivityReportDocument(reportId, null)
    vi.mocked(adminR2.send).mockRejectedValue(new Error("r2 down"))

    const result = await deleteActivityReport(reportId)

    expect(result).toEqual({ ok: true, value: { removedFiles: [expect.any(String)] } })
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "activity_report_document:orphan_file" }),
    )
  })

  it("waits for the opportunity lock like every other writer of the mission", async () => {
    const { opportunityId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId)
    const held = Promise.withResolvers<undefined>()
    const locked = Promise.withResolvers<undefined>()
    const holder = prisma.$transaction(async (tx) => {
      await lockRow(tx, "Opportunity", opportunityId)
      locked.resolve(undefined)
      await held.promise
    })
    await locked.promise

    const deletion = deleteActivityReport(reportId)
    const settled = await Promise.race([deletion.then(() => true), sleep(300).then(() => false)])
    held.resolve(undefined)
    await holder
    await deletion

    expect(settled).toBe(false)
  })

  it("reports a missing report", async () => {
    const missing = activityReportIdSchema.parse("0198a000-0000-7000-8000-000000000000")

    const result = await deleteActivityReport(missing)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("replaceActivityReportSection", () => {
  it("replaces a section under lock without version", async () => {
    const { opportunityId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId, { content: null })

    const result = await replaceActivityReportSection(reportId, {
      heading: "Semaine 2",
      content: "- Cadrage",
    })

    const stored = await storedReport(reportId)
    expect(result).toEqual({ ok: true, value: true })
    expect(stored.content).toContain("## Semaine 2 : 11 au 15/01\n\n- Cadrage\n")
  })

  it("refuses an unknown section and writes nothing", async () => {
    const { opportunityId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(opportunityId, phaseId, { content: "# Autre\n" })

    const result = await replaceActivityReportSection(reportId, {
      heading: "Inconnue",
      content: "x",
    })

    expect(result).toEqual({ ok: false, error: { code: "section_not_found" } })
    expect((await storedReport(reportId)).content).toBe("# Autre\n")
  })

  it("reports a missing report", async () => {
    const missing = activityReportIdSchema.parse("missing-report")

    const result = await replaceActivityReportSection(missing, {
      heading: "Semaine 2",
      content: "",
    })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
