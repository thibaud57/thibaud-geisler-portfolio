import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { CONTACT_DETAILS_TEMPLATE, leadDetailsTemplate } from "@/lib/crm/details-templates"
import { companyIdSchema, personIdSchema } from "@/lib/ids"
import { constraintViolation } from "@/testing/matchers"
import {
  holdWrite,
  idOf,
  loadPerson,
  prisma,
  rejectNextTransactionWrite,
  resetDatabase,
  seedAction,
  seedInterview,
  seedOpportunity,
  seedPerson,
  seedReportWithRecipient,
  seedSignal,
  storedContactVersion,
} from "@/testing/prisma"
import { findContactDeletionFacts } from "@/server/queries/contacts"

import {
  attachContact,
  createContact,
  deleteContact,
  updateContact,
  type ContactWriteData,
} from "./contacts"

function contactData(overrides: Partial<ContactWriteData> = {}): ContactWriteData {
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
    types: ["COLLEGUE"],
    status: "ACTIF",
    ...overrides,
  }
}

const role = () => ({ types: ["COLLEGUE" as const], status: "ACTIF" as const })

beforeEach(async () => {
  await resetDatabase(["Company", "Contact", "Lead", "Opportunity", "Person"])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("createContact", () => {
  it("creates a contact with a new person", async () => {
    const result = await createContact(contactData({ email: "jane.doe@example.com" }))

    const person = await prisma.person.findFirstOrThrow({ include: { contact: true, lead: true } })
    expect(result).toEqual({ ok: true, value: { personId: person.id } })
    expect(person).toMatchObject({
      name: "Jane Doe",
      email: "jane.doe@example.com",
      lead: null,
      contact: { types: ["COLLEGUE"], status: "ACTIF" },
    })
  })

  it("returns person_conflict exists naming the lead the email already belongs to", async () => {
    await seedPerson({ email: "john.roe@example.com" })

    const result = await createContact(contactData({ email: "john.roe@example.com" }))

    expect(result).toEqual({
      ok: false,
      error: {
        code: "person_conflict",
        conflict: {
          reason: "exists",
          field: "email",
          personName: "John Roe",
          roles: { lead: true, contact: false },
        },
      },
    })
    expect(await prisma.person.count()).toBe(1)
  })

  it("returns company_not_found when the company is gone", async () => {
    const result = await createContact(contactData({ companyId: companyIdSchema.parse("missing") }))

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
    expect(await prisma.person.count()).toBe(0)
  })
})

describe("attachContact", () => {
  it("attaches a contact to a lead and swaps an untouched lead template", async () => {
    const person = await seedPerson({ details: leadDetailsTemplate("OUTBOUND") })

    const result = await attachContact(idOf(person), role())

    expect(result).toEqual({ ok: true, value: { personId: person.id } })
    expect(await loadPerson(person.id)).toMatchObject({
      details: CONTACT_DETAILS_TEMPLATE,
      contact: { types: ["COLLEGUE"], status: "ACTIF" },
      lead: { origin: "OUTBOUND" },
    })
  })

  it("keeps written details when attaching", async () => {
    const written = "# 🎯 Contexte\n\nRencontré lors d'un salon."
    const person = await seedPerson({ details: written })

    await attachContact(idOf(person), role())

    expect((await loadPerson(person.id)).details).toBe(written)
  })

  it("returns not_a_lead for a person without the lead role", async () => {
    const person = await seedPerson({}, { lead: false, contact: false })

    const result = await attachContact(idOf(person), role())

    expect(result).toEqual({
      ok: false,
      error: { code: "person_conflict", conflict: { reason: "not_a_lead", field: "personId" } },
    })
    expect((await loadPerson(person.id)).contact).toBeNull()
  })

  it("returns exists with both roles for a person who is already a contact", async () => {
    const person = await seedPerson({}, { lead: true, contact: true })

    const result = await attachContact(idOf(person), role())

    expect(result).toEqual({
      ok: false,
      error: {
        code: "person_conflict",
        conflict: {
          reason: "exists",
          field: "personId",
          personName: "John Roe",
          roles: { lead: true, contact: true },
        },
      },
    })
  })

  it("returns opted_out with its date for an opposed lead and leaves no contact role", async () => {
    const optedOutAt = new Date("2026-03-11T23:30:00Z")
    const person = await seedPerson({ name: null, optedOutAt })

    const result = await attachContact(idOf(person), role())

    expect(result).toEqual({
      ok: false,
      error: {
        code: "person_conflict",
        conflict: { reason: "opted_out", field: "personId", optedOutAt },
      },
    })
    expect((await loadPerson(person.id)).contact).toBeNull()
  })

  it("returns person_missing for a person that does not exist", async () => {
    const result = await attachContact(personIdSchema.parse("missing"), role())

    expect(result).toEqual({
      ok: false,
      error: { code: "person_conflict", conflict: { reason: "person_missing", field: "personId" } },
    })
  })
})

describe("updateContact with an expected version", () => {
  it("refuses an update after an agent wrote the status without a version", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })
    const before = await storedContactVersion(person.id)
    await updateContact(idOf(person), { status: "INACTIF" })

    const result = await updateContact(idOf(person), { types: ["MENTOR"] }, before)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await loadPerson(person.id)).toMatchObject({
      contact: { status: "INACTIF", types: [] },
    })
  })

  it("refuses an update after a write of the person alone", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })
    const before = await storedContactVersion(person.id)
    await prisma.person.update({ where: { id: person.id }, data: { phone: "0199000000" } })

    const result = await updateContact(idOf(person), { status: "INACTIF" }, before)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await loadPerson(person.id)).toMatchObject({ contact: { status: "ACTIF" } })
  })

  it("waits for a write in progress on the person, then refuses its outdated version", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })
    const before = await storedContactVersion(person.id)
    const agentWrite = await holdWrite((tx) =>
      tx.person.update({ where: { id: person.id }, data: { phone: "0199000000" } }),
    )

    const result = await agentWrite.resolveAfterCommit(
      updateContact(idOf(person), { status: "INACTIF" }, before),
    )

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await loadPerson(person.id)).toMatchObject({ contact: { status: "ACTIF" } })
  })

  it("writes when the version is the current one", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })
    const current = await storedContactVersion(person.id)

    const result = await updateContact(idOf(person), { status: "INACTIF" }, current)

    expect(result).toEqual({ ok: true, value: { personId: person.id } })
    expect(await loadPerson(person.id)).toMatchObject({ contact: { status: "INACTIF" } })
  })
})

describe("updateContact", () => {
  it("updates the person and the contact role together", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })

    const result = await updateContact(idOf(person), {
      name: "Jane Doe",
      status: "INACTIF",
      types: ["MENTOR"],
    })

    expect(result).toEqual({ ok: true, value: { personId: person.id } })
    expect(await loadPerson(person.id)).toMatchObject({
      name: "Jane Doe",
      contact: { status: "INACTIF", types: ["MENTOR"] },
    })
  })

  it("returns person_locked when updating an opted-out person", async () => {
    const person = await seedPerson({ optedOutAt: new Date() }, { lead: false, contact: true })

    const result = await updateContact(idOf(person), { name: "Jane Doe" })

    expect(result).toEqual({ ok: false, error: { code: "person_locked" } })
    expect((await loadPerson(person.id)).name).toBe("John Roe")
  })

  it("reports the lock rather than a duplicate on an opted-out person", async () => {
    const person = await seedPerson({ optedOutAt: new Date() }, { lead: false, contact: true })
    await seedPerson({ name: "Acme Contact", email: "acme.contact@example.com" })

    const result = await updateContact(idOf(person), { email: "acme.contact@example.com" })

    expect(result).toEqual({ ok: false, error: { code: "person_locked" } })
  })

  it("returns not_found for a person without the contact role", async () => {
    const person = await seedPerson()

    const result = await updateContact(idOf(person), { name: "Jane Doe" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect((await loadPerson(person.id)).name).toBe("John Roe")
  })

  it("returns person_conflict exists when the new email belongs to another person", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })
    await seedPerson({ name: "Acme Contact", email: "acme.contact@example.com" })

    const result = await updateContact(idOf(person), { email: "acme.contact@example.com" })

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "person_conflict",
        conflict: { reason: "exists", personName: "Acme Contact" },
      },
    })
  })

  it("replaces a details section in the same transaction as the patch", async () => {
    const person = await seedPerson(
      { details: "# Contexte\n\nancien\n" },
      { lead: false, contact: true },
    )

    const result = await updateContact(idOf(person), {
      status: "INACTIF",
      detailsSection: { heading: "Contexte", content: "nouveau" },
    })

    expect(result.ok).toBe(true)
    expect(await loadPerson(person.id)).toMatchObject({
      details: "# Contexte\n\nnouveau\n",
      contact: { status: "INACTIF" },
    })
  })
})

describe("unique and foreign key violations", () => {
  it.each([
    ["email", "Person_email_key"],
    ["linkedinUrl", "Person_linkedinUrl_key"],
    ["email", "Person_other_key"],
  ] as const)("maps a person violation to identity_taken on %s (%s)", async (field, index) => {
    rejectNextTransactionWrite("person", constraintViolation("P2002", index))

    const result = await createContact(contactData())

    expect(result).toEqual({ ok: false, error: { code: "identity_taken", field } })
  })

  it.each(["Contact_pkey", "Contact_personId_key"])(
    "maps a unique violation on %s to identity_taken on personId",
    async (index) => {
      const person = await seedPerson()
      rejectNextTransactionWrite("contact", constraintViolation("P2002", index))

      const result = await attachContact(idOf(person), role())

      expect(result).toEqual({ ok: false, error: { code: "identity_taken", field: "personId" } })
    },
  )

  it("tells a missing person from a missing company on a foreign key violation", async () => {
    const person = await seedPerson()
    rejectNextTransactionWrite("contact", constraintViolation("P2003", "Contact_personId_fkey"))

    const result = await attachContact(idOf(person), role())

    expect(result).toEqual({
      ok: false,
      error: { code: "person_conflict", conflict: { reason: "person_missing", field: "personId" } },
    })
  })
})

describe("deleteContact", () => {
  it("keeps a person who is a recipient of a sent report, without role", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })
    const reportId = await seedReportWithRecipient(person.id, new Date("2027-02-02"))

    const result = await deleteContact(idOf(person))

    expect(result).toMatchObject({ ok: true, value: { personId: person.id, personRemoved: false } })
    expect(await prisma.contact.count()).toBe(0)
    expect(await prisma.person.count()).toBe(1)
    const report = await prisma.activityReport.findUniqueOrThrow({
      where: { id: reportId },
      select: { recipients: { select: { id: true } } },
    })
    expect(report.recipients).toEqual([{ id: person.id }])
  })

  it("removes a person who is a recipient of an unsent report only, with their recipient line", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })
    const reportId = await seedReportWithRecipient(person.id, null)

    const result = await deleteContact(idOf(person))

    expect(result).toMatchObject({ ok: true, value: { personRemoved: true } })
    expect(await prisma.person.count()).toBe(0)
    const report = await prisma.activityReport.findUniqueOrThrow({
      where: { id: reportId },
      select: { recipients: { select: { id: true } } },
    })
    expect(report.recipients).toEqual([])
  })

  it("removes a contact with no other role, naming its person, signals, actions and interviews", async () => {
    const person = await seedPerson({}, { lead: false, contact: true })
    const signal = await seedSignal({ personId: person.id })
    const action = await seedAction(person.id)
    const interview = await seedInterview(await seedOpportunity(), "CLIENT_FINAL", {
      correspondents: { connect: { id: person.id } },
    })

    const result = await deleteContact(idOf(person))

    expect(result).toEqual({
      ok: true,
      value: {
        personId: person.id,
        personRemoved: true,
        signalIds: [signal.id],
        actionIds: [action.id],
        interviewIds: [interview.id],
      },
    })
    expect(await prisma.person.count()).toBe(0)
    expect(await prisma.interview.count()).toBe(1)
  })

  it("keeps the person and everything attached to them when they remain a lead", async () => {
    const person = await seedPerson({}, { lead: true, contact: true })
    await seedSignal({ personId: person.id })
    await seedAction(person.id)

    const result = await deleteContact(idOf(person))

    expect(result).toEqual({
      ok: true,
      value: {
        personId: person.id,
        personRemoved: false,
        signalIds: [],
        actionIds: [],
        interviewIds: [],
      },
    })
    expect(await prisma.contact.count()).toBe(0)
    expect(await prisma.lead.count()).toBe(1)
    expect(await prisma.signal.count()).toBe(1)
    expect(await prisma.prospectingAction.count()).toBe(1)
  })

  it.each([
    ["an unknown person", () => Promise.resolve({ id: "missing" })],
    ["a person without the contact role", () => seedPerson({}, { lead: true, contact: false })],
  ])("returns not_found for %s", async (_label, seed) => {
    const person = await seed()

    const result = await deleteContact(personIdSchema.parse(person.id))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("findContactDeletionFacts", () => {
  it("names the contact and counts the interviews and opportunities it ties", async () => {
    const person = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })
    const opportunityId = await seedOpportunity({ referrerId: person.id })
    await seedInterview(opportunityId, "CLIENT_FINAL", {
      correspondents: { connect: { id: person.id } },
    })

    const facts = await findContactDeletionFacts(idOf(person))

    expect(facts).toEqual({ label: "Jane Doe", interviewCount: 1, referredCount: 1, reports: [] })
  })

  it("lists the reports the contact receives, sent or not", async () => {
    const person = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })
    const sentId = await seedReportWithRecipient(person.id, new Date("2027-02-02"))

    const facts = await findContactDeletionFacts(idOf(person))

    expect(facts?.reports).toEqual([{ id: sentId, month: "2027-01", sent: true }])
  })

  it("returns null for a person without the contact role", async () => {
    const person = await seedPerson({}, { lead: true, contact: false })

    const facts = await findContactDeletionFacts(idOf(person))

    expect(facts).toBeNull()
  })
})
