import { beforeEach, describe, expect, it } from "vitest"

import { prospectingActionIdSchema, type PersonId } from "@/lib/ids"
import { constraintViolation } from "@/testing/matchers"
import {
  actionIdOf,
  idOf,
  MONDAY_MIDNIGHT_IN_PARIS,
  OPTED_OUT_AT,
  prisma,
  rejectNextTransactionWrite,
  resetDatabase,
  seedAction,
  seedOptedOutLead,
  seedPerson,
  storedAction,
  storedRecordVersion,
} from "@/testing/prisma"

import {
  createProspectingAction,
  deleteProspectingAction,
  updateProspectingAction,
  type ProspectingActionWriteData,
} from "./prospecting-actions"

const TUESDAY_MIDNIGHT_IN_PARIS = new Date("2026-03-09T23:00:00Z")
const REPLY = "Merci, on peut en parler jeudi."
const UNKNOWN_ACTION = prospectingActionIdSchema.parse("missing-action")

function actionData(
  personId: PersonId,
  overrides: Partial<ProspectingActionWriteData> = {},
): ProspectingActionWriteData {
  return {
    title: "Relance proposition",
    personId,
    channel: "DM_LINKEDIN",
    status: "A_FAIRE",
    occurredAt: MONDAY_MIDNIGHT_IN_PARIS,
    respondedAt: null,
    message: null,
    reply: null,
    ...overrides,
  }
}

beforeEach(async () => {
  await resetDatabase(["Contact", "Lead", "Person", "ProspectingAction"])
})

describe("createProspectingAction", () => {
  it("creates an action and returns its id", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })

    const result = await createProspectingAction(actionData(idOf(jane), { message: "Bonjour" }))

    const stored = await prisma.prospectingAction.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({
      title: "Relance proposition",
      personId: jane.id,
      status: "A_FAIRE",
      occurredAt: MONDAY_MIDNIGHT_IN_PARIS,
      message: "Bonjour",
    })
  })

  it("rejects a person without a lead role and an opted-out lead with its date", async () => {
    const contact = await seedPerson({ name: "Jane Doe" }, { lead: false, contact: true })
    const opposed = await seedOptedOutLead()

    const withoutRole = await createProspectingAction(actionData(idOf(contact)))
    const optedOut = await createProspectingAction(actionData(idOf(opposed)))

    expect(withoutRole).toEqual({
      ok: false,
      error: { code: "person_conflict", conflict: { reason: "no_lead_role", field: "personId" } },
    })
    expect(optedOut).toEqual({
      ok: false,
      error: {
        code: "person_conflict",
        conflict: { reason: "opted_out", field: "personId", optedOutAt: OPTED_OUT_AT },
      },
    })
    expect(await prisma.prospectingAction.count()).toBe(0)
  })

  it("returns person_not_found on a foreign key violation of personId", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    rejectNextTransactionWrite(
      "prospectingAction",
      constraintViolation("P2003", "ProspectingAction_personId_fkey"),
    )

    const result = await createProspectingAction(actionData(idOf(jane)))

    expect(result).toEqual({ ok: false, error: { code: "person_not_found" } })
  })

  it("rejects a status the channel forbids on create", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })

    const result = await createProspectingAction(
      actionData(idOf(jane), { channel: "CALL", status: "REPONDU" }),
    )

    expect(result).toEqual({ ok: false, error: { code: "status_not_allowed" } })
    expect(await prisma.prospectingAction.count()).toBe(0)
  })

  it("sets the reply time of an action created as replied and keeps its day", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const before = new Date()

    await createProspectingAction(actionData(idOf(jane), { status: "REPONDU", reply: REPLY }))

    const stored = await prisma.prospectingAction.findFirstOrThrow()
    expect(stored.occurredAt).toEqual(MONDAY_MIDNIGHT_IN_PARIS)
    expect(stored.reply).toBe(REPLY)
    expect(stored.respondedAt?.getTime()).toBeGreaterThanOrEqual(before.getTime())
  })
})

describe("updateProspectingAction with an expected version", () => {
  const storedVersion = (id: string) => storedRecordVersion(storedAction(id))

  it("refuses an update after an agent wrote the message without a version", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id))
    const before = await storedVersion(id)
    await updateProspectingAction(id, { message: "Bonjour" })

    const result = await updateProspectingAction(id, { title: "Relance" }, before)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await storedAction(id)).toMatchObject({
      message: "Bonjour",
      title: "Relance proposition",
    })
  })

  it("writes when the version is the current one", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id))
    const current = await storedVersion(id)

    const result = await updateProspectingAction(id, { title: "Relance" }, current)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedAction(id)).toMatchObject({ title: "Relance" })
  })
})

describe("updateProspectingAction", () => {
  it("sets the reply time and takes the sending time on a status-only patch to REPONDU", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id))
    const before = new Date()

    const result = await updateProspectingAction(id, { status: "REPONDU" })

    const stored = await storedAction(id)
    expect(result).toEqual({ ok: true, value: { id } })
    expect(stored.status).toBe("REPONDU")
    expect(stored.respondedAt?.getTime()).toBeGreaterThanOrEqual(before.getTime())
    expect(stored.occurredAt.getTime()).toBeGreaterThanOrEqual(before.getTime())
  })

  it("keeps the stored reply time and the stored day when the patch changes the title only", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const respondedAt = new Date("2026-03-10T09:00:00Z")
    const id = actionIdOf(
      await seedAction(jane.id, { status: "REPONDU", respondedAt, reply: REPLY }),
    )

    await updateProspectingAction(id, { title: "Nouveau titre" })

    expect(await storedAction(id)).toMatchObject({
      title: "Nouveau titre",
      status: "REPONDU",
      occurredAt: MONDAY_MIDNIGHT_IN_PARIS,
      respondedAt,
      reply: REPLY,
    })
  })

  it("keeps the reply when absent and clears it when null", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(
      await seedAction(jane.id, {
        status: "REPONDU",
        respondedAt: new Date("2026-03-10T09:00:00Z"),
        reply: REPLY,
      }),
    )

    await updateProspectingAction(id, { message: "Relance envoyée" })
    const kept = (await storedAction(id)).reply
    await updateProspectingAction(id, { reply: null })
    const cleared = (await storedAction(id)).reply

    expect(kept).toBe(REPLY)
    expect(cleared).toBeNull()
  })

  it("clears the reply and its time when the status leaves the replied statuses", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(
      await seedAction(jane.id, {
        status: "REPONDU",
        respondedAt: new Date("2026-03-10T09:00:00Z"),
        reply: REPLY,
      }),
    )

    await updateProspectingAction(id, { status: "FAIT" })

    expect(await storedAction(id)).toMatchObject({
      status: "FAIT",
      respondedAt: null,
      reply: null,
    })
  })

  it("rejects a status the channel forbids from a patch carrying only the status", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id, { channel: "CALL", status: "FAIT" }))

    const result = await updateProspectingAction(id, { status: "REFUSE" })

    expect(result).toEqual({ ok: false, error: { code: "status_not_allowed" } })
    expect((await storedAction(id)).status).toBe("FAIT")
  })

  it("rejects a status the channel forbids from a patch carrying only the channel", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(
      await seedAction(jane.id, {
        status: "REPONDU",
        respondedAt: new Date("2026-03-10T09:00:00Z"),
        reply: REPLY,
      }),
    )

    const result = await updateProspectingAction(id, { channel: "CALL" })

    expect(result).toEqual({ ok: false, error: { code: "status_not_allowed" } })
    expect((await storedAction(id)).channel).toBe("DM_LINKEDIN")
  })

  it("rejects ignoring a message that was never sent", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id))

    const result = await updateProspectingAction(id, { status: "IGNORE" })

    expect(result).toEqual({ ok: false, error: { code: "unsent_action_ignored" } })
    expect((await storedAction(id)).status).toBe("A_FAIRE")
  })

  it("allows ignoring a planned call", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id, { channel: "CALL" }))

    const result = await updateProspectingAction(id, { status: "IGNORE" })

    expect(result).toEqual({ ok: true, value: { id } })
    expect((await storedAction(id)).status).toBe("IGNORE")
  })

  it("stores no response date when a call is converted", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id, { channel: "CALL", status: "FAIT" }))

    await updateProspectingAction(id, {
      status: "CONVERTI",
      respondedAt: TUESDAY_MIDNIGHT_IN_PARIS,
      reply: REPLY,
    })

    expect(await storedAction(id)).toMatchObject({
      status: "CONVERTI",
      respondedAt: null,
      reply: null,
    })
  })

  it("takes the day of the patch when it differs from the stored one", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id))

    await updateProspectingAction(id, { occurredAt: TUESDAY_MIDNIGHT_IN_PARIS })

    expect((await storedAction(id)).occurredAt).toEqual(TUESDAY_MIDNIGHT_IN_PARIS)
  })

  it("guards the stored person when the patch omits personId", async () => {
    const opposed = await seedOptedOutLead()
    const id = actionIdOf(await seedAction(opposed.id))

    const result = await updateProspectingAction(id, { title: "Réécrit" })

    expect(result).toEqual({
      ok: false,
      error: {
        code: "person_conflict",
        conflict: { reason: "opted_out", field: "personId", optedOutAt: OPTED_OUT_AT },
      },
    })
    expect((await storedAction(id)).title).toBe("Relance proposition")
  })

  it("refuses to move an action to a person without a lead role or to an opted-out lead", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const contact = await seedPerson({ name: "Sami Bernard" }, { lead: false, contact: true })
    const opposed = await seedOptedOutLead()
    const id = actionIdOf(await seedAction(jane.id))

    const toContact = await updateProspectingAction(id, { personId: idOf(contact) })
    const toOpposed = await updateProspectingAction(id, { personId: idOf(opposed) })

    expect(toContact).toMatchObject({ ok: false, error: { conflict: { reason: "no_lead_role" } } })
    expect(toOpposed).toMatchObject({ ok: false, error: { conflict: { reason: "opted_out" } } })
    expect((await storedAction(id)).personId).toBe(jane.id)
  })

  it("returns person_not_found on a foreign key violation of personId", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const other = await seedPerson({ name: "Sami Bernard" })
    const id = actionIdOf(await seedAction(jane.id))
    rejectNextTransactionWrite(
      "prospectingAction",
      constraintViolation("P2003", "ProspectingAction_personId_fkey"),
      "update",
    )

    const result = await updateProspectingAction(id, { personId: idOf(other) })

    expect(result).toEqual({ ok: false, error: { code: "person_not_found" } })
  })

  it("answers not_found for an unknown action", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })

    const withPerson = await updateProspectingAction(UNKNOWN_ACTION, { personId: idOf(jane) })
    const withoutPerson = await updateProspectingAction(UNKNOWN_ACTION, { title: "x" })

    expect(withPerson).toEqual({ ok: false, error: { code: "not_found" } })
    expect(withoutPerson).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteProspectingAction", () => {
  it("removes the action and keeps its person and their other actions", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id))
    const kept = await seedAction(jane.id, { title: "Premier message" })

    const result = await deleteProspectingAction(id)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.prospectingAction.findMany({ select: { id: true } })).toEqual([
      { id: kept.id },
    ])
    expect(await prisma.person.count()).toBe(1)
  })

  it("removes the action of an opted-out person", async () => {
    const jane = await seedOptedOutLead()
    const id = actionIdOf(await seedAction(jane.id))

    const result = await deleteProspectingAction(id)

    expect(result.ok).toBe(true)
    expect(await prisma.prospectingAction.count()).toBe(0)
  })

  it("answers not_found on a second call", async () => {
    const jane = await seedPerson({ name: "Jane Doe" })
    const id = actionIdOf(await seedAction(jane.id))
    await deleteProspectingAction(id)

    const result = await deleteProspectingAction(id)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
