import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))

import { CRM_ENTITY_NAMES } from "@/server/mcp/crm/registry"
import { ISO_INSTANT, jsonOf, setupMcpSession } from "@/testing/mcp"
import {
  CLOSED_WEEK_FRIDAY,
  prisma,
  resetDatabase,
  seedAction,
  seedAcceptedOpportunity,
  seedCompanyWithLegalEntity,
  seedEngagementJournal,
  seedEngagementNote,
  seedEsn,
  seedOptedOutLead,
  seedPerson,
  seedReview,
  seedSignal,
  seedSourcingCandidate,
  storedSignal,
} from "@/testing/prisma"
import type { TestTable } from "@/testing/test-tables"

const { call } = setupMcpSession("crm")

const DATED_TABLES = [
  "Company",
  "Address",
  "LegalEntity",
  "Publisher",
  "Person",
  "Opportunity",
  "Interview",
  "EngagementJournal",
  "EngagementNote",
  "ProspectingAction",
  "Signal",
  "WeeklyReview",
  "SourcingCandidate",
] as const satisfies readonly TestTable[]

// Des dates qui encadrent minuit à Paris (été et hiver) : un décalage d'un jour s'y voit.
async function seedDatedRecords() {
  const esn = await seedEsn()
  const acme = await seedCompanyWithLegalEntity({
    publisher: {
      create: {
        apeCode: "6201Z",
        registrationType: "RCS",
        publicEmail: "contact@example.com",
        vatLiableSince: new Date("2026-01-15T00:00:00Z"),
        vatRegimeSince: new Date("2026-02-15T00:00:00Z"),
      },
    },
  })
  const jane = await seedPerson(
    { name: "Jane Doe", metAt: new Date("2026-10-05T00:00:00Z"), companyId: acme.id },
    { lead: true, contact: true },
  )
  const optedOut = await seedOptedOutLead()
  const opportunity = await prisma.opportunity.create({
    data: {
      title: "Mission",
      startMonth: new Date("2026-11-01T00:00:00Z"),
      clientId: acme.id,
      intermediaryId: esn.id,
      referrerId: jane.id,
    },
  })
  const interview = await prisma.interview.create({
    data: {
      opportunityId: opportunity.id,
      side: "CLIENT_FINAL",
      type: "TECHNIQUE",
      scheduledAt: new Date("2026-11-20T10:00:00Z"),
      correspondents: { connect: { id: jane.id } },
    },
  })
  const action = await seedAction(jane.id, {
    status: "REPONDU",
    occurredAt: new Date("2026-07-13T22:00:00Z"),
    respondedAt: new Date("2026-11-22T22:59:59Z"),
  })
  const acmeSignal = await seedSignal(
    { companyId: acme.id },
    { occurredOn: new Date("2026-10-01T00:00:00Z") },
  )
  const janeSignal = await seedSignal(
    { personId: jane.id },
    { occurredOn: new Date("2026-10-02T00:00:00Z"), content: "Post sur l'IA générative" },
  )
  const review = await seedReview()
  const candidate = await seedSourcingCandidate({ occurredOn: new Date("2026-10-27T00:00:00Z") })
  const engagement = await seedAcceptedOpportunity({
    title: "Engagement",
    contract: "CDI",
    startMonth: new Date("2026-11-01T00:00:00Z"),
  })
  await seedEngagementJournal(engagement, { endMonth: new Date("2026-12-01T00:00:00Z") })
  const engagementNote = await seedEngagementNote(engagement, {
    date: new Date("2026-11-30T00:00:00Z"),
  })
  return {
    esn: esn.id,
    acme: acme.id,
    jane: jane.id,
    optedOut: optedOut.id,
    opportunity: opportunity.id,
    interview: interview.id,
    action: action.id,
    acmeSignal: acmeSignal.id,
    janeSignal: janeSignal.id,
    review: review.id,
    candidate: candidate.id,
    engagement,
    engagementNote,
  }
}

type DatedIds = Awaited<ReturnType<typeof seedDatedRecords>>
type Path = readonly (string | number)[]

// Les blocs en lecture seule partagent ces fixtures, semées une fois pour le fichier.
let seeded: DatedIds
beforeAll(async () => {
  seeded = await seedDatedRecords()
})

function valueAt(body: unknown, path: Path): unknown {
  return path.reduce<unknown>((node, key) => {
    const next: unknown = typeof node === "object" && node !== null ? Reflect.get(node, key) : null
    return next
  }, body)
}

interface DateCase {
  label: string
  request: (ids: DatedIds) => { name: string; args: Record<string, unknown> }
  path: Path
  expected: unknown
}

const inFetch =
  (entity: string, id: (ids: DatedIds) => string) =>
  (path: Path, expected: unknown): DateCase => ({
    label: `crm_fetch ${entity} ${path.join(".")}`,
    request: (ids) => ({ name: "crm_fetch", args: { entity, id: id(ids) } }),
    path,
    expected,
  })

const inQuery =
  (entity: string, filters?: (ids: DatedIds) => Record<string, unknown>) =>
  (field: string, expected: unknown): DateCase => ({
    label: `crm_query ${entity} rows.${field}`,
    request: (ids) => ({
      name: "crm_query",
      args: { entity, filters: filters?.(ids) },
    }),
    path: ["rows", 0, field],
    expected,
  })

const inSearch =
  (entity: string, query: string) =>
  (expected: string): DateCase => ({
    label: `crm_search ${entity} hint`,
    request: () => ({ name: "crm_search", args: { query, entities: [entity] } }),
    path: ["results", 0, "hint"],
    expected,
  })

const companyFetch = inFetch("company", ({ acme }) => acme)
const esnFetch = inFetch("company", ({ esn }) => esn)
const leadFetch = inFetch("lead", ({ jane }) => jane)
const optedOutFetch = inFetch("lead", ({ optedOut }) => optedOut)
const contactFetch = inFetch("contact", ({ jane }) => jane)
const opportunityFetch = inFetch("opportunity", ({ opportunity }) => opportunity)
const interviewFetch = inFetch("interview", ({ interview }) => interview)
const actionFetch = inFetch("prospecting-action", ({ action }) => action)
const companySignalFetch = inFetch("signal", ({ acmeSignal }) => acmeSignal)
const leadSignalFetch = inFetch("signal", ({ janeSignal }) => janeSignal)
const reviewFetch = inFetch("weekly-review", ({ review }) => review)
const candidateFetch = inFetch("sourcing-candidate", ({ candidate }) => candidate)
const journalFetch = inFetch("engagement-journal", ({ engagement }) => engagement)
const noteFetch = inFetch("engagement-note", ({ engagementNote }) => engagementNote)

const DATE_CASES: readonly DateCase[] = [
  companyFetch(["signals", 0, "occurredOn"], "2026-10-01"),
  companyFetch(["opportunitiesAsClient", 0, "startMonth"], "2026-11"),
  esnFetch(["opportunitiesAsIntermediary", 0, "startMonth"], "2026-11"),
  companyFetch(["legalEntity", "publisher", "vatLiableSince"], "2026-01-15"),
  companyFetch(["legalEntity", "publisher", "vatRegimeSince"], "2026-02-15"),
  companyFetch(["opportunitiesAsClient", 0, "createdAt"], ISO_INSTANT),
  inQuery("company", () => ({ types: ["ESN_RECRUTEMENT"] }))("updatedAt", ISO_INSTANT),
  leadFetch(["metAt"], "2026-10-05"),
  leadFetch(["signals", 0, "occurredOn"], "2026-10-02"),
  leadFetch(["opportunities", 0, "startMonth"], "2026-11"),
  leadFetch(["opportunities", 0, "createdAt"], ISO_INSTANT),
  leadFetch(["interviews", 0, "scheduledAt"], "2026-11-20T11:00:00.000+01:00"),
  leadFetch(["interviews", 0, "createdAt"], ISO_INSTANT),
  leadFetch(["lastContactAt"], "2026-11-22"),
  companyFetch(["lastInteractionAt"], "2026-11-22"),
  optedOutFetch(["optedOutAt"], "2026-10-01T02:00:00.000+02:00"),
  contactFetch(["metAt"], "2026-10-05"),
  opportunityFetch(["startMonth"], "2026-11"),
  opportunityFetch(["interviews", 0, "scheduledAt"], "2026-11-20T11:00:00.000+01:00"),
  opportunityFetch(["interviews", 0, "createdAt"], ISO_INSTANT),
  inQuery("opportunity")("startMonth", "2026-11"),
  interviewFetch(["scheduledAt"], "2026-11-20T11:00:00.000+01:00"),
  inQuery("interview")("scheduledAt", "2026-11-20T11:00:00.000+01:00"),
  inSearch("interview", "mission")("Mission · 2026-11-20T11:00:00.000+01:00"),
  actionFetch(["occurredAt"], "2026-07-14"),
  actionFetch(["respondedAt"], "2026-11-22"),
  inQuery("prospecting-action")("occurredAt", "2026-07-14"),
  inQuery("prospecting-action")("respondedAt", "2026-11-22"),
  inSearch("prospecting-action", "relance")("Jane Doe · 2026-07-14 · REPONDU"),
  companySignalFetch(["occurredOn"], "2026-10-01"),
  leadSignalFetch(["occurredOn"], "2026-10-02"),
  inQuery("signal", ({ acme }) => ({ companyId: acme }))("occurredOn", "2026-10-01"),
  inQuery("signal", ({ jane }) => ({ personId: jane }))("occurredOn", "2026-10-02"),
  inSearch("signal", "développeurs")("Acme · 2026-10-01"),
  reviewFetch(["closingFriday"], CLOSED_WEEK_FRIDAY),
  inQuery("weekly-review")("closingFriday", CLOSED_WEEK_FRIDAY),
  inSearch("weekly-review", CLOSED_WEEK_FRIDAY)(CLOSED_WEEK_FRIDAY),
  candidateFetch(["occurredOn"], "2026-10-27"),
  journalFetch(["startMonth"], "2026-11"),
  journalFetch(["endMonth"], "2026-12"),
  noteFetch(["date"], "2026-11-30"),
  inQuery("engagement-note", ({ engagement }) => ({ opportunityId: engagement }))(
    "date",
    "2026-11-30",
  ),
]

// Les dates des fixtures sont celles d'un mois à venir : l'horloge passe après elles, sinon `lastContactAt` les écarterait comme futures.
function freezeClockAfterFixtures() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T12:00:00Z") })
  })
  afterEach(() => {
    vi.useRealTimers()
  })
}

describe("dates of every entity in crm_fetch, crm_query and crm_search", () => {
  freezeClockAfterFixtures()

  it.each(DATE_CASES)("renders $label", async ({ request, path, expected }) => {
    const { name, args } = request(seeded)

    const result = await call(name, args)

    expect(valueAt(jsonOf(result), path)).toEqual(expected)
  })
})

// Une fiche liée ajoutée sans conversion ferait sortir ses jours en instants : chaque clé de jour est contrôlée où qu'elle soit.
const DAY_KEYS = new Set([
  "metAt",
  "occurredOn",
  "occurredAt",
  "respondedAt",
  "lastContactAt",
  "lastInteractionAt",
  "vatLiableSince",
  "vatRegimeSince",
  "closingFriday",
  "date",
])
const MONTH_KEYS = new Set(["startMonth", "endMonth"])
const ISO_DAY: unknown = expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)
const ISO_MONTH: unknown = expect.stringMatching(/^\d{4}-\d{2}$/)

function dayFieldsIn(body: unknown): [string, unknown][] {
  if (Array.isArray(body)) return body.flatMap(dayFieldsIn)
  if (typeof body !== "object" || body === null) return []
  return Object.entries(body).flatMap(([key, value]): [string, unknown][] => [
    ...(DAY_KEYS.has(key) || MONTH_KEYS.has(key) ? [[key, value] as [string, unknown]] : []),
    ...dayFieldsIn(value),
  ])
}

describe("day fields nested anywhere in crm_fetch and crm_query", () => {
  freezeClockAfterFixtures()

  it("renders every day as YYYY-MM-DD and every month as YYYY-MM", async () => {
    const ids = seeded
    const fetches: [string, string][] = [
      ["company", ids.acme],
      ["company", ids.esn],
      ["lead", ids.jane],
      ["contact", ids.jane],
      ["opportunity", ids.opportunity],
      ["interview", ids.interview],
      ["prospecting-action", ids.action],
      ["signal", ids.acmeSignal],
      ["signal", ids.janeSignal],
      ["weekly-review", ids.review],
      ["sourcing-candidate", ids.candidate],
      ["engagement-journal", ids.engagement],
      ["engagement-note", ids.engagementNote],
    ]

    const bodies = [
      ...(await Promise.all(
        fetches.map(async ([entity, id]) => jsonOf(await call("crm_fetch", { entity, id }))),
      )),
      ...(await Promise.all(
        CRM_ENTITY_NAMES.map(async (entity) =>
          jsonOf(
            await call("crm_query", {
              entity,
              filters: entity === "engagement-note" ? { opportunityId: ids.engagement } : undefined,
            }),
          ),
        ),
      )),
    ]

    const fields = bodies.flatMap(dayFieldsIn).filter(([, value]) => value !== null)
    expect(fields.length).toBeGreaterThan(10)
    expect(fields).toEqual(fields.map(([key]) => [key, MONTH_KEYS.has(key) ? ISO_MONTH : ISO_DAY]))
  })
})

interface RoundTrip {
  label: string
  read: (ids: DatedIds) => Record<string, unknown>
  path: Path
  write: (ids: DatedIds, value: unknown) => Record<string, unknown>
  stored: (ids: DatedIds) => Promise<Date | null>
  expected: Date
}

const writeSignalDay =
  (id: (ids: DatedIds) => string) =>
  (ids: DatedIds, value: unknown): Record<string, unknown> => ({
    entity: "signal",
    id: id(ids),
    fields: { occurredOn: value },
  })

const writeStartMonth = ({ opportunity }: DatedIds, value: unknown): Record<string, unknown> => ({
  entity: "opportunity",
  id: opportunity,
  fields: { startMonth: value },
})

const storedStartMonth = async ({ opportunity }: DatedIds) =>
  (await prisma.opportunity.findUniqueOrThrow({ where: { id: opportunity } })).startMonth

const NOVEMBER = new Date("2026-11-01T00:00:00Z")

const ROUND_TRIPS: readonly RoundTrip[] = [
  {
    label: "a signal in its company",
    read: ({ acme }) => ({ entity: "company", id: acme }),
    path: ["signals", 0, "occurredOn"],
    write: writeSignalDay(({ acmeSignal }) => acmeSignal),
    stored: async ({ acmeSignal }) => (await storedSignal(acmeSignal)).occurredOn,
    expected: new Date("2026-10-01T00:00:00Z"),
  },
  {
    label: "a signal in its lead",
    read: ({ jane }) => ({ entity: "lead", id: jane }),
    path: ["signals", 0, "occurredOn"],
    write: writeSignalDay(({ janeSignal }) => janeSignal),
    stored: async ({ janeSignal }) => (await storedSignal(janeSignal)).occurredOn,
    expected: new Date("2026-10-02T00:00:00Z"),
  },
  {
    label: "an opportunity in its client company",
    read: ({ acme }) => ({ entity: "company", id: acme }),
    path: ["opportunitiesAsClient", 0, "startMonth"],
    write: writeStartMonth,
    stored: storedStartMonth,
    expected: NOVEMBER,
  },
  {
    label: "an opportunity in its intermediary company",
    read: ({ esn }) => ({ entity: "company", id: esn }),
    path: ["opportunitiesAsIntermediary", 0, "startMonth"],
    write: writeStartMonth,
    stored: storedStartMonth,
    expected: NOVEMBER,
  },
  {
    label: "an opportunity in its referrer lead",
    read: ({ jane }) => ({ entity: "lead", id: jane }),
    path: ["opportunities", 0, "startMonth"],
    write: writeStartMonth,
    stored: storedStartMonth,
    expected: NOVEMBER,
  },
  {
    label: "an interview in its correspondent lead",
    read: ({ jane }) => ({ entity: "lead", id: jane }),
    path: ["interviews", 0, "scheduledAt"],
    write: ({ interview }, value) => ({
      entity: "interview",
      id: interview,
      fields: { scheduledAt: value },
    }),
    stored: async ({ interview }) =>
      (await prisma.interview.findUniqueOrThrow({ where: { id: interview } })).scheduledAt,
    expected: new Date("2026-11-20T10:00:00Z"),
  },
]

describe("dates read in linked records in crm_update", () => {
  // Ce bloc écrit : il vide les tables des fixtures et les resème à chaque test.
  beforeEach(async () => {
    await resetDatabase(DATED_TABLES)
  })

  it.each(ROUND_TRIPS)(
    "accepts the date of $label as read, without shifting it",
    async ({ read, path, write, stored, expected }) => {
      const ids = await seedDatedRecords()
      const value = valueAt(jsonOf(await call("crm_fetch", read(ids))), path)

      const result = await call("crm_update", write(ids, value))

      expect(result.isError).toBeFalsy()
      expect(await stored(ids)).toEqual(expected)
    },
  )
})
