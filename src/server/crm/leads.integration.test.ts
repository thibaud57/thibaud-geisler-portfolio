import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { EMPTY_QUALIFICATION } from "@/lib/crm/lead-qualification"
import { OPTED_OUT_HIT_LABEL } from "@/lib/crm/opted-out-label"
import { optOutEndOf } from "@/lib/crm/person-retention"
import { companyIdSchema, personIdSchema } from "@/lib/ids"
import { constraintViolation } from "@/testing/matchers"
import {
  holdWrite,
  idOf,
  loadPerson,
  OPTED_OUT_AT,
  prisma,
  rejectNextTransactionWrite,
  resetDatabase,
  seedAction,
  seedInterview,
  seedLeadAt,
  seedOpportunity,
  seedOptedOutLead,
  seedPerson,
  seedReportWithRecipient,
  seedSignal,
  storedLead,
  storedLeadVersion,
} from "@/testing/prisma"

import { findLeadDeletionFacts, findRetentionOverLeadIds } from "@/server/queries/leads"

import { createLead, deleteLead, findLeadJobFacts, updateLead, type LeadWriteData } from "./leads"

const FULL = { budgetPoints: 3, needPoints: 2, authorityPoints: 1, fitPoints: 2 } as const

function createdPersonId(created: Awaited<ReturnType<typeof createLead>>) {
  if (!created.ok) throw new Error(`createLead failed: ${created.error.code}`)
  return personIdSchema.parse(created.value.personId)
}

function leadData(overrides: Partial<LeadWriteData> = {}): LeadWriteData {
  return {
    name: "Jane Doe",
    jobRole: null,
    zone: null,
    email: null,
    phone: null,
    linkedinUrl: null,
    metAt: null,
    notes: null,
    details: null,
    companyId: null,
    origin: "OUTBOUND",
    status: "NOUVEAU",
    interest: null,
    channel: null,
    ...EMPTY_QUALIFICATION,
    ...overrides,
  }
}

beforeEach(async () => {
  await resetDatabase(["Company", "Contact", "Lead", "Opportunity", "Person"])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("createLead", () => {
  it("creates a lead with its person", async () => {
    const result = await createLead(
      leadData({ email: "jane.doe@example.com", status: "DISCUSSION" }),
    )

    expect(result.ok).toBe(true)
    const person = await prisma.person.findFirstOrThrow({ include: { lead: true } })
    expect(result).toEqual({ ok: true, value: { personId: person.id } })
    expect(person).toMatchObject({
      name: "Jane Doe",
      email: "jane.doe@example.com",
      lead: { origin: "OUTBOUND", status: "DISCUSSION" },
    })
  })

  it("leaves the score empty when no point is given", async () => {
    await createLead(leadData())

    const lead = await prisma.lead.findFirstOrThrow()
    expect(lead.score).toBeNull()
  })

  it("computes the score from the points given at creation", async () => {
    const result = await createLead(leadData({ origin: "INBOUND", ...FULL }))

    expect(result.ok).toBe(true)
    expect(await prisma.lead.findFirstOrThrow()).toMatchObject({ ...FULL, score: 8 })
  })

  it("returns person_conflict exists with the existing name and roles", async () => {
    await seedPerson({ email: "john.roe@example.com" }, { lead: false, contact: true })

    const result = await createLead(leadData({ email: "john.roe@example.com" }))

    expect(result).toEqual({
      ok: false,
      error: {
        code: "person_conflict",
        conflict: {
          reason: "exists",
          field: "email",
          personName: "John Roe",
          roles: { lead: false, contact: true },
        },
      },
    })
    expect(await prisma.person.count()).toBe(1)
  })

  it("returns person_conflict opted_out over a duplicate on the other identifier", async () => {
    const optedOutAt = new Date("2026-03-11T23:30:00Z")
    await seedPerson({ name: null, email: "john.roe@example.com", optedOutAt })
    await seedPerson({
      name: "Acme Contact",
      linkedinUrl: "https://www.linkedin.com/in/acme_contact_example",
    })

    const result = await createLead(
      leadData({
        email: "john.roe@example.com",
        linkedinUrl: "https://www.linkedin.com/in/acme_contact_example",
      }),
    )

    expect(result).toEqual({
      ok: false,
      error: {
        code: "person_conflict",
        conflict: { reason: "opted_out", field: "email", optedOutAt },
      },
    })
  })

  it("returns company_not_found when the company is gone", async () => {
    const result = await createLead(leadData({ companyId: companyIdSchema.parse("missing") }))

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
    expect(await prisma.person.count()).toBe(0)
  })

  it.each([
    ["email", "Person_email_key"],
    ["linkedinUrl", "Person_linkedinUrl_key"],
  ] as const)("maps a unique violation on %s to identity_taken", async (field, index) => {
    rejectNextTransactionWrite("person", constraintViolation("P2002", index))

    const result = await createLead(leadData())

    expect(result).toEqual({ ok: false, error: { code: "identity_taken", field } })
  })
})

describe("updateLead with an expected version", () => {
  it("refuses an update after an agent wrote the interest without a version", async () => {
    const person = await seedPerson()
    const before = await storedLeadVersion(person.id)
    await updateLead(idOf(person), { interest: "HOT" })

    const result = await updateLead(idOf(person), { status: "PERDU" }, before)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await storedLead(person.id)).toMatchObject({ interest: "HOT", status: "NOUVEAU" })
  })

  it("refuses an update after a write of the person alone", async () => {
    const person = await seedPerson()
    const before = await storedLeadVersion(person.id)
    await prisma.person.update({ where: { id: person.id }, data: { phone: "0199000000" } })

    const result = await updateLead(idOf(person), { status: "PERDU" }, before)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await storedLead(person.id)).toMatchObject({ status: "NOUVEAU" })
  })

  it("waits for a write in progress on the person, then refuses its outdated version", async () => {
    const person = await seedPerson()
    const before = await storedLeadVersion(person.id)
    const agentWrite = await holdWrite((tx) =>
      tx.person.update({ where: { id: person.id }, data: { phone: "0199000000" } }),
    )

    const result = await agentWrite.resolveAfterCommit(
      updateLead(idOf(person), { status: "PERDU" }, before),
    )

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await storedLead(person.id)).toMatchObject({ status: "NOUVEAU" })
  })

  it("writes when the version is the current one", async () => {
    const person = await seedPerson()
    const current = await storedLeadVersion(person.id)

    const result = await updateLead(idOf(person), { status: "PERDU" }, current)

    expect(result).toEqual({ ok: true, value: { personId: person.id } })
    expect(await storedLead(person.id)).toMatchObject({ status: "PERDU" })
  })
})

describe("updateLead", () => {
  it("updates the person and the lead together", async () => {
    const person = await seedPerson({ email: "john.roe@example.com" })

    const result = await updateLead(idOf(person), {
      name: "Jane Doe",
      status: "PERDU",
    })

    expect(result).toEqual({ ok: true, value: { personId: person.id } })
    expect(await loadPerson(person.id)).toMatchObject({
      name: "Jane Doe",
      email: "john.roe@example.com",
      lead: { status: "PERDU" },
    })
  })

  it("recomputes the score when a point changes and keeps the other points", async () => {
    const created = await createLead(leadData(FULL))
    const personId = createdPersonId(created)

    await updateLead(personId, { fitPoints: 0 })

    expect(await storedLead(personId)).toMatchObject({ ...FULL, fitPoints: 0, score: 6 })
  })

  it("keeps a carried-over score when another field changes, even with four empty points sent", async () => {
    const person = await seedPerson()
    await prisma.lead.update({ where: { personId: person.id }, data: { score: 7 } })

    await updateLead(idOf(person), {
      status: "DISCUSSION",
      ...EMPTY_QUALIFICATION,
    })

    expect(await storedLead(person.id)).toMatchObject({ status: "DISCUSSION", score: 7 })
  })

  it("replaces a carried-over score once a point is set", async () => {
    const person = await seedPerson()
    await prisma.lead.update({ where: { personId: person.id }, data: { score: 7 } })

    await updateLead(idOf(person), { needPoints: 3 })

    expect(await storedLead(person.id)).toMatchObject({ needPoints: 3, score: 3 })
  })

  it("clears the score when every point is cleared", async () => {
    const created = await createLead(leadData(FULL))
    const personId = createdPersonId(created)

    await updateLead(personId, EMPTY_QUALIFICATION)

    expect(await storedLead(personId)).toMatchObject({ budgetPoints: null, score: null })
  })

  it("clears points and score when the origin changes", async () => {
    const created = await createLead(leadData({ origin: "INBOUND", ...FULL }))
    const personId = createdPersonId(created)

    await updateLead(personId, { origin: "OUTBOUND" })

    expect(await storedLead(personId)).toMatchObject({
      origin: "OUTBOUND",
      ...EMPTY_QUALIFICATION,
      score: null,
    })
  })

  it("keeps the points the write gives when the origin changes", async () => {
    const created = await createLead(leadData({ origin: "INBOUND", ...FULL }))
    const personId = createdPersonId(created)

    await updateLead(personId, { origin: "OUTBOUND", needPoints: 1 })

    expect(await storedLead(personId)).toMatchObject({
      origin: "OUTBOUND",
      budgetPoints: null,
      needPoints: 1,
      score: 1,
    })
  })

  it("returns person_locked when updating an opted-out person", async () => {
    const person = await seedPerson({ optedOutAt: new Date("2026-03-11T23:30:00Z") })

    const result = await updateLead(idOf(person), { name: "Jane Doe" })

    expect(result).toEqual({ ok: false, error: { code: "person_locked" } })
    expect((await loadPerson(person.id)).name).toBe("John Roe")
  })

  it("reports the lock rather than a duplicate on an opted-out person", async () => {
    const person = await seedPerson({ optedOutAt: new Date("2026-03-11T23:30:00Z") })
    await seedPerson({ name: "Acme Contact", email: "acme.contact@example.com" })

    const result = await updateLead(idOf(person), { email: "acme.contact@example.com" })

    expect(result).toEqual({ ok: false, error: { code: "person_locked" } })
  })

  it("returns person_conflict exists when the new email belongs to another person", async () => {
    const person = await seedPerson()
    await seedPerson({ name: "Acme Contact", email: "acme.contact@example.com" })

    const result = await updateLead(idOf(person), { email: "acme.contact@example.com" })

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "person_conflict",
        conflict: { reason: "exists", personName: "Acme Contact" },
      },
    })
  })

  it("returns not_found for a person that does not exist", async () => {
    const result = await updateLead(personIdSchema.parse("missing"), { name: "Jane Doe" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("returns not_found for a person without the lead role", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })

    const result = await updateLead(idOf(person), { name: "Jane Doe" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect((await loadPerson(person.id)).name).toBe("John Roe")
  })

  it("returns company_not_found when the company is gone", async () => {
    const person = await seedPerson()

    const result = await updateLead(idOf(person), { companyId: companyIdSchema.parse("missing") })

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
  })

  it("patches partially without reading the identity that is absent", async () => {
    const person = await seedPerson()
    await seedPerson({
      name: "Acme Contact",
      linkedinUrl: "https://www.linkedin.com/in/acme_contact_example",
    })

    const result = await updateLead(idOf(person), { email: "jane.doe@example.com" })

    expect(result.ok).toBe(true)
    expect(await loadPerson(person.id)).toMatchObject({
      email: "jane.doe@example.com",
      linkedinUrl: null,
      name: "John Roe",
    })
  })

  it("replaces a details section in the same transaction as the patch", async () => {
    const person = await seedPerson({ details: "# Contexte\n\nancien\n\n# Suite\n\nà garder\n" })

    const result = await updateLead(idOf(person), {
      status: "DISCUSSION",
      detailsSection: { heading: "Contexte", content: "nouveau" },
    })

    expect(result.ok).toBe(true)
    expect(await loadPerson(person.id)).toMatchObject({
      details: "# Contexte\n\nnouveau\n\n# Suite\n\nà garder\n",
      lead: { status: "DISCUSSION" },
    })
  })

  it("writes nothing when the details section is missing", async () => {
    const person = await seedPerson({ details: "# Contexte\n\nancien\n" })

    const result = await updateLead(idOf(person), {
      name: "Jane Doe",
      detailsSection: { heading: "Absente", content: "nouveau" },
    })

    expect(result).toEqual({
      ok: false,
      error: { code: "section_not_found", headings: ["Contexte"] },
    })
    expect(await loadPerson(person.id)).toMatchObject({
      name: "John Roe",
      details: "# Contexte\n\nancien\n",
    })
  })

  it("returns no_details when the person has no details to patch", async () => {
    const person = await seedPerson()

    const result = await updateLead(idOf(person), {
      detailsSection: { heading: "Contexte", content: "nouveau" },
    })

    expect(result).toEqual({ ok: false, error: { code: "no_details" } })
  })
})

describe("qualification points in the database", () => {
  it("refuses a point above its pillar maximum", async () => {
    const person = await seedPerson()

    const write = prisma.lead.update({
      where: { personId: person.id },
      data: { authorityPoints: 3 },
    })

    await expect(write).rejects.toThrow()
    expect(
      (await prisma.lead.findUniqueOrThrow({ where: { personId: person.id } })).authorityPoints,
    ).toBeNull()
  })
})

describe("findLeadJobFacts", () => {
  it.each([
    ["tells that a lead who opted out is one", () => seedOptedOutLead(), { optedOut: true }],
    ["tells that a lead who did not opt out is not one", () => seedPerson(), { optedOut: false }],
    [
      "returns null for a person who is not a lead",
      () => seedPerson({}, { lead: false, contact: true }),
      null,
    ],
  ])("%s", async (_label, seed, expected) => {
    const person = await seed()

    const facts = await findLeadJobFacts(idOf(person))

    expect(facts).toEqual(expected)
  })
})

describe("deleteLead", () => {
  it("keeps a person who is a recipient of a sent report, without role", async () => {
    const person = await seedPerson()
    const reportId = await seedReportWithRecipient(person.id, new Date("2027-02-02"))

    const result = await deleteLead(idOf(person))

    expect(result).toMatchObject({ ok: true, value: { personId: person.id, personRemoved: false } })
    expect(await prisma.lead.count()).toBe(0)
    expect(await prisma.person.count()).toBe(1)
    const report = await prisma.activityReport.findUniqueOrThrow({
      where: { id: reportId },
      select: { recipients: { select: { id: true } } },
    })
    expect(report.recipients).toEqual([{ id: person.id }])
  })

  it("removes a person who is a recipient of an unsent report only, with their recipient line", async () => {
    const person = await seedPerson()
    const reportId = await seedReportWithRecipient(person.id, null)

    const result = await deleteLead(idOf(person))

    expect(result).toMatchObject({ ok: true, value: { personRemoved: true } })
    expect(await prisma.person.count()).toBe(0)
    const report = await prisma.activityReport.findUniqueOrThrow({
      where: { id: reportId },
      select: { recipients: { select: { id: true } } },
    })
    expect(report.recipients).toEqual([])
  })

  it("removes a lead with no other role, naming its person, signals and actions", async () => {
    const person = await seedPerson()
    const signal = await seedSignal({ personId: person.id })
    const action = await seedAction(person.id)

    const result = await deleteLead(idOf(person))

    expect(result).toEqual({
      ok: true,
      value: {
        personId: person.id,
        personRemoved: true,
        signalIds: [signal.id],
        actionIds: [action.id],
        interviewIds: [],
      },
    })
    expect(await prisma.person.count()).toBe(0)
    expect(await prisma.prospectingAction.count()).toBe(0)
  })

  it("keeps the person, their actions and interviews when they remain a contact", async () => {
    const person = await seedPerson({}, { lead: true, contact: true })
    await seedSignal({ personId: person.id })
    await seedAction(person.id)

    const result = await deleteLead(idOf(person))

    expect(result).toMatchObject({
      ok: true,
      value: {
        personRemoved: false,
        signalIds: [expect.any(String)],
        actionIds: [],
        interviewIds: [],
      },
    })
    expect(await prisma.lead.count()).toBe(0)
    expect(await prisma.contact.count()).toBe(1)
    expect(await prisma.signal.count()).toBe(0)
    expect(await prisma.prospectingAction.count()).toBe(1)
  })

  it("detaches the interviews the removed person attended", async () => {
    const person = await seedPerson()
    const opportunityId = await seedOpportunity()
    const interview = await seedInterview(opportunityId, "CLIENT_FINAL", {
      correspondents: { connect: { id: person.id } },
    })

    const result = await deleteLead(idOf(person))

    expect(result).toMatchObject({ ok: true, value: { interviewIds: [interview.id] } })
    const kept = await prisma.interview.findUniqueOrThrow({
      where: { id: interview.id },
      include: { correspondents: true },
    })
    expect(kept.correspondents).toEqual([])
  })

  it("refuses a person who opted out a year ago, giving the end of the three years", async () => {
    const optedOutAt = new Date(Date.now() - 365 * 24 * 3600 * 1000)
    const person = await seedPerson({ name: null, optedOutAt, email: "john.roe@example.com" })

    const result = await deleteLead(idOf(person))

    expect(result).toEqual({
      ok: false,
      error: { code: "opted_out_locked", until: optOutEndOf(optedOutAt) },
    })
    expect(await prisma.lead.count()).toBe(1)
  })

  it("removes a person whose three years of opposition are over", async () => {
    const person = await seedPerson({
      name: null,
      optedOutAt: new Date("2020-01-15T00:00:00Z"),
      email: "john.roe@example.com",
    })

    const result = await deleteLead(idOf(person))

    expect(result).toMatchObject({ ok: true, value: { personRemoved: true } })
    expect(await prisma.person.count()).toBe(0)
  })

  it.each([
    ["an unknown person", () => Promise.resolve({ id: "missing" })],
    ["a person without the lead role", () => seedPerson({}, { lead: false, contact: true })],
  ])("returns not_found for %s", async (_label, seed) => {
    const person = await seed()

    const result = await deleteLead(personIdSchema.parse(person.id))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("findLeadDeletionFacts", () => {
  const NOW = new Date("2026-12-12T00:00:00Z")

  it("flags a lead whose last contact is more than three years old as over", async () => {
    const person = await seedLeadAt({
      status: "PERDU",
      createdAt: new Date("2020-01-01T00:00:00Z"),
    })
    await seedAction(person.id, { respondedAt: new Date("2022-06-01T00:00:00Z") })
    await seedInterview(await seedOpportunity(), "CLIENT_FINAL", {
      correspondents: { connect: { id: person.id } },
    })

    const facts = await findLeadDeletionFacts(idOf(person), NOW)

    expect(facts).toEqual({
      label: "Jane Doe",
      optedOut: false,
      status: "PERDU",
      retentionEnd: new Date("2025-06-01T00:00:00Z"),
      retentionOver: true,
      actionCount: 1,
      interviewCount: 1,
      referredCount: 0,
    })
  })

  it("keeps a recent lead inside its retention and counts what it referred", async () => {
    const person = await seedLeadAt({
      status: "PERDU",
      createdAt: new Date("2026-06-01T00:00:00Z"),
    })
    await seedOpportunity({ referrerId: person.id })

    const facts = await findLeadDeletionFacts(idOf(person), NOW)

    expect(facts).toMatchObject({
      retentionEnd: new Date("2029-06-01T00:00:00Z"),
      retentionOver: false,
      referredCount: 1,
    })
  })

  it("names a person who opted out by the generic label and ends at three years from the opposition", async () => {
    const person = await seedOptedOutLead()

    const facts = await findLeadDeletionFacts(idOf(person), NOW)

    expect(facts).toMatchObject({
      label: OPTED_OUT_HIT_LABEL,
      optedOut: true,
      retentionEnd: optOutEndOf(OPTED_OUT_AT),
      retentionOver: false,
    })
  })

  it("returns null for a person without the lead role", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })

    const facts = await findLeadDeletionFacts(idOf(person), NOW)

    expect(facts).toBeNull()
  })
})

describe("findRetentionOverLeadIds", () => {
  it("returns the lead past its retention and not the recent one", async () => {
    const now = new Date("2026-12-12T00:00:00Z")
    const old = await seedLeadAt(
      { createdAt: new Date("2020-01-01T00:00:00Z") },
      { name: "Old Lead" },
    )
    await seedLeadAt({ createdAt: new Date("2026-06-01T00:00:00Z") }, { name: "New Lead" })

    const ids = await findRetentionOverLeadIds(now)

    expect(ids).toEqual([old.id])
  })
})
