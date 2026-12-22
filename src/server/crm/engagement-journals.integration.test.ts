import { beforeEach, describe, expect, it } from "vitest"

import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import { zonedToday } from "@/lib/date-time"
import { engagementNoteIdSchema, opportunityIdSchema } from "@/lib/ids"
import { NO_JOURNAL_VERSION } from "@/lib/record-version"
import type { EngagementJournalInput } from "@/lib/schemas/engagement-journal"
import {
  CDI_START_MONTH,
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedAcmeCdi,
  seedEngagementJournal,
  seedEngagementNote,
  seedOpportunity,
  storedRecordVersion,
} from "@/testing/prisma"

import {
  addEngagementNote,
  createEngagementJournal,
  deleteEngagementJournal,
  deleteEngagementNote,
  saveEngagementJournal,
  updateEngagementJournal,
  updateEngagementNote,
} from "./engagement-journals"
import { deleteOpportunity, updateOpportunity } from "./opportunities"

const UNKNOWN_OPPORTUNITY = opportunityIdSchema.parse("missing-opportunity")
const UNKNOWN_NOTE = engagementNoteIdSchema.parse("missing-note")

function journalInput(overrides: Partial<EngagementJournalInput> = {}): EngagementJournalInput {
  return { exitRole: null, endMonth: null, details: null, ...overrides }
}

const seedCdi = () => seedAcceptedOpportunity({ contract: "CDI", startMonth: CDI_START_MONTH })

// Un journal ne laisse plus quitter le statut accepté : cet état ne subsiste que sur des données antérieures à la règle.
const leaveAcceptedStatus = (id: string) =>
  prisma.opportunity.update({ where: { id }, data: { status: "EN_PAUSE" } })

const storedJournal = (id: string) =>
  prisma.engagementJournal.findUniqueOrThrow({ where: { opportunityId: id } })

beforeEach(async () => {
  await resetDatabase(["Company", "EngagementJournal", "EngagementNote", "Opportunity"])
})

describe("saveEngagementJournal", () => {
  it("creates the journal of an accepted CDI with the template on first write, then updates it", async () => {
    const id = await seedAcmeCdi()

    const created = await saveEngagementJournal(
      id,
      journalInput({ exitRole: "Lead développeur", endMonth: new Date("2025-10-01") }),
      NO_JOURNAL_VERSION,
    )
    const version = await storedRecordVersion(storedJournal(id))
    const updated = await saveEngagementJournal(
      id,
      journalInput({ exitRole: "Lead développeur", details: "# 💬 Ressenti\n\nÉquipe soudée\n" }),
      version,
    )

    expect(created).toEqual({ ok: true, value: { id } })
    expect(updated).toEqual({ ok: true, value: { id } })
    expect(await storedJournal(id)).toMatchObject({
      exitRole: "Lead développeur",
      endMonth: null,
      details: "# 💬 Ressenti\n\nÉquipe soudée\n",
    })
  })

  it("keeps the template when the first write carries no details", async () => {
    const id = await seedAcmeCdi()

    await saveEngagementJournal(id, journalInput({ exitRole: "Lead" }), undefined)

    expect(await storedJournal(id)).toMatchObject({
      endMonth: null,
      details: ENGAGEMENT_DETAILS_TEMPLATE,
    })
  })

  it("refuses the journal of an opportunity that is not accepted", async () => {
    const id = await seedOpportunity({ status: "PROPOSEE", contract: "CDI" })

    const result = await saveEngagementJournal(id, journalInput(), undefined)

    expect(result).toEqual({ ok: false, error: { code: "not_engagement" } })
    expect(await prisma.engagementJournal.count()).toBe(0)
  })

  it("refuses the journal once the opportunity left the accepted status", async () => {
    const id = await seedAcmeCdi()
    await seedEngagementJournal(id)
    await leaveAcceptedStatus(id)

    const saved = await saveEngagementJournal(id, journalInput({ exitRole: "Lead" }), undefined)
    const noted = await addEngagementNote(id, { text: "Point" }, new Date("2027-01-04"))

    expect(saved).toEqual({ ok: false, error: { code: "not_engagement" } })
    expect(noted).toEqual({ ok: false, error: { code: "not_engagement" } })
    expect(await prisma.engagementNote.count()).toBe(0)
  })

  it("reports an unknown opportunity", async () => {
    const result = await saveEngagementJournal(UNKNOWN_OPPORTUNITY, journalInput(), undefined)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("refuses an end month on a freelance contract", async () => {
    const id = await seedAcceptedOpportunity({ contract: "FREELANCE", startMonth: CDI_START_MONTH })

    const result = await saveEngagementJournal(
      id,
      journalInput({ endMonth: new Date("2025-10-01") }),
      undefined,
    )

    expect(result).toEqual({ ok: false, error: { code: "end_on_freelance" } })
    expect(await prisma.engagementJournal.count()).toBe(0)
  })

  it("refuses an end month before the start", async () => {
    const id = await seedAcmeCdi()

    const before = await saveEngagementJournal(
      id,
      journalInput({ endMonth: new Date("2022-03-01") }),
      undefined,
    )
    const sameMonth = await saveEngagementJournal(
      id,
      journalInput({ endMonth: CDI_START_MONTH }),
      undefined,
    )

    expect(before).toEqual({ ok: false, error: { code: "end_before_start" } })
    expect(sameMonth.ok).toBe(true)
  })

  it("refuses a save on a stale version", async () => {
    const id = await seedAcmeCdi()
    await seedEngagementJournal(id)
    const opened = await storedRecordVersion(storedJournal(id))
    await updateEngagementJournal(id, { exitRole: "Écrit par un agent" })

    const result = await saveEngagementJournal(id, journalInput({ exitRole: "Lead" }), opened)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await storedJournal(id)).toMatchObject({ exitRole: "Écrit par un agent" })
  })

  it("checks the absent journal version", async () => {
    const id = await seedAcmeCdi()

    const wrongVersion = await saveEngagementJournal(id, journalInput(), "2000-01-01T00:00:00.000Z")
    const first = await saveEngagementJournal(
      id,
      journalInput({ exitRole: "Lead" }),
      NO_JOURNAL_VERSION,
    )
    const second = await saveEngagementJournal(id, journalInput(), NO_JOURNAL_VERSION)

    expect(wrongVersion).toEqual({ ok: false, error: { code: "stale" } })
    expect(first.ok).toBe(true)
    expect(second).toEqual({ ok: false, error: { code: "stale" } })
  })

  it("accepts a form opened before the first note created the journal", async () => {
    const id = await seedAcmeCdi()
    await addEngagementNote(id, { text: "Premier jour" }, new Date("2027-01-04"))

    const result = await saveEngagementJournal(
      id,
      journalInput({ details: "# 💬 Ressenti\n\nÉquipe soudée\n" }),
      NO_JOURNAL_VERSION,
    )

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedJournal(id)).toMatchObject({
      details: "# 💬 Ressenti\n\nÉquipe soudée\n",
    })
    expect(await prisma.engagementNote.count()).toBe(1)
  })
})

describe("createEngagementJournal", () => {
  it("refuses to create a journal that already exists", async () => {
    const id = await seedAcmeCdi()

    const first = await createEngagementJournal(id, { exitRole: "Lead" })
    const second = await createEngagementJournal(id, { exitRole: "Autre" })

    expect(first).toEqual({ ok: true, value: { id } })
    expect(second).toEqual({ ok: false, error: { code: "journal_exists" } })
    expect(await storedJournal(id)).toMatchObject({
      exitRole: "Lead",
      details: ENGAGEMENT_DETAILS_TEMPLATE,
    })
  })
})

describe("updateEngagementJournal", () => {
  it("replaces one details section and keeps the others", async () => {
    const id = await seedAcmeCdi()
    await seedEngagementJournal(id, { exitRole: "Lead" })

    const result = await updateEngagementJournal(id, {}, { heading: "Ressenti", content: "Bien" })

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedJournal(id)).toMatchObject({
      exitRole: "Lead",
      details: ENGAGEMENT_DETAILS_TEMPLATE.replace("# 💬 Ressenti\n", "# 💬 Ressenti\n\nBien\n"),
    })
  })

  it("starts from the template when a section is written on a journal whose details were emptied", async () => {
    const id = await seedAcmeCdi()
    await seedEngagementJournal(id, { details: null })

    const result = await updateEngagementJournal(id, {}, { heading: "Ressenti", content: "Bien" })

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedJournal(id)).toMatchObject({
      details: ENGAGEMENT_DETAILS_TEMPLATE.replace("# 💬 Ressenti\n", "# 💬 Ressenti\n\nBien\n"),
    })
  })

  it("answers not found for an absent journal and reports an unknown section", async () => {
    const withoutJournal = await seedCdi()
    const withJournal = await seedCdi()
    await seedEngagementJournal(withJournal)

    const absent = await updateEngagementJournal(withoutJournal, { exitRole: "Lead" })
    const unknown = await updateEngagementJournal(
      withJournal,
      {},
      { heading: "Absente", content: "x" },
    )

    expect(absent).toEqual({ ok: false, error: { code: "not_found" } })
    expect(unknown).toMatchObject({ ok: false, error: { code: "section_not_found" } })
  })
})

describe("engagement notes", () => {
  it("creates the journal with the template when a note is added to an engagement without one", async () => {
    const id = await seedAcmeCdi()

    const result = await addEngagementNote(
      id,
      { text: "Point d'étape", date: new Date("2026-06-20") },
      new Date("2026-07-01"),
    )

    expect(result.ok).toBe(true)
    expect(await storedJournal(id)).toMatchObject({ details: ENGAGEMENT_DETAILS_TEMPLATE })
    expect(
      await prisma.engagementNote.findFirstOrThrow({ where: { opportunityId: id } }),
    ).toMatchObject({
      text: "Point d'étape",
      date: new Date("2026-06-20"),
    })
  })

  it("dates a note of today in the app time zone by default", async () => {
    const id = await seedAcmeCdi()
    // 22h30 UTC le 30 juin : déjà le 1er juillet à Paris.
    const today = zonedToday(new Date("2026-06-30T22:30:00Z"))

    await addEngagementNote(id, { text: "Retour de recette" }, today)

    expect(
      await prisma.engagementNote.findFirstOrThrow({ where: { opportunityId: id } }),
    ).toMatchObject({
      date: new Date("2026-07-01"),
    })
  })

  it("reports an unknown opportunity and one that is not accepted", async () => {
    const proposed = await seedOpportunity({ status: "PROPOSEE" })

    const unknown = await addEngagementNote(UNKNOWN_OPPORTUNITY, { text: "x" }, new Date())
    const refused = await addEngagementNote(proposed, { text: "x" }, new Date())

    expect(unknown).toEqual({ ok: false, error: { code: "not_found" } })
    expect(refused).toEqual({ ok: false, error: { code: "not_engagement" } })
  })

  it("updates then deletes a note", async () => {
    const id = await seedAcmeCdi()
    await seedEngagementJournal(id)
    const noteId = await seedEngagementNote(id, { text: "Avant" })

    const updated = await updateEngagementNote(noteId, { text: "Après" })
    const deleted = await deleteEngagementNote(noteId)
    const again = await deleteEngagementNote(noteId)

    expect(updated).toEqual({ ok: true, value: { id: noteId } })
    expect(deleted).toEqual({ ok: true, value: { id: noteId } })
    expect(again).toEqual({ ok: false, error: { code: "not_found" } })
    expect(await prisma.engagementNote.count()).toBe(0)
  })

  it("reports an unknown note on update", async () => {
    const result = await updateEngagementNote(UNKNOWN_NOTE, { text: "x" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("notes once the opportunity left the accepted status", () => {
  it("refuses to update or delete a note", async () => {
    const id = await seedCdi()
    await seedEngagementJournal(id)
    const noteId = await seedEngagementNote(id, { text: "Avant" })
    await leaveAcceptedStatus(id)

    const updated = await updateEngagementNote(noteId, { text: "Après" })
    const deleted = await deleteEngagementNote(noteId)

    expect(updated).toEqual({ ok: false, error: { code: "not_engagement" } })
    expect(deleted).toEqual({ ok: false, error: { code: "not_engagement" } })
    expect(await prisma.engagementNote.findUniqueOrThrow({ where: { id: noteId } })).toMatchObject({
      text: "Avant",
    })
  })

  it("still lets the journal be deleted", async () => {
    const id = await seedCdi()
    await seedEngagementJournal(id)
    await seedEngagementNote(id)
    await leaveAcceptedStatus(id)

    const result = await deleteEngagementJournal(id)
    const opportunityDeleted = await deleteOpportunity(id)

    expect(result.ok).toBe(true)
    expect(await prisma.engagementJournal.count()).toBe(0)
    expect(opportunityDeleted).toMatchObject({ ok: true })
  })
})

describe("deleteEngagementJournal", () => {
  it("deletes a journal with its notes and keeps the opportunity", async () => {
    const id = await seedAcmeCdi()
    await seedEngagementJournal(id)
    const first = await seedEngagementNote(id, { text: "Une" })
    const second = await seedEngagementNote(id, { text: "Deux" })

    const result = await deleteEngagementJournal(id)

    expect(result.ok && [...result.value.noteIds].sort()).toEqual([first, second].sort())
    expect(await prisma.engagementJournal.count()).toBe(0)
    expect(await prisma.engagementNote.count()).toBe(0)
    expect(await prisma.opportunity.count({ where: { id } })).toBe(1)
  })

  it("answers not found when there is no journal", async () => {
    const id = await seedAcmeCdi()

    const result = await deleteEngagementJournal(id)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("opportunity carrying a journal", () => {
  it("refuses to delete an opportunity that carries a journal", async () => {
    const id = await seedAcmeCdi()
    await seedEngagementJournal(id)

    const result = await deleteOpportunity(id)

    expect(result).toEqual({ ok: false, error: { code: "has_journal" } })
    expect(await prisma.opportunity.count({ where: { id } })).toBe(1)
  })

  it("refuses leaving the accepted status while a journal exists, written or not", async () => {
    const id = await seedAcmeCdi()
    await seedEngagementJournal(id)

    const result = await updateOpportunity(id, { status: "EN_PAUSE" })

    expect(result).toEqual({ ok: false, error: { code: "has_journal" } })
    expect(await prisma.opportunity.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "ACCEPTEE",
    })
    expect(await prisma.engagementJournal.count()).toBe(1)
  })

  it("lets an opportunity with a journal change another field and keep its status", async () => {
    const id = await seedAcmeCdi()
    await seedEngagementJournal(id)

    const result = await updateOpportunity(id, { status: "ACCEPTEE", role: "Lead" })

    expect(result.ok).toBe(true)
  })
})
