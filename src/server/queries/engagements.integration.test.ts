import { beforeEach, describe, expect, it } from "vitest"

import {
  ADMIN_COMPANIES_PATH,
  ADMIN_OPPORTUNITIES_PATH,
  ADMIN_PROJECTS_PATH,
  missionPagePath,
} from "@/lib/admin/routes"
import { detailHref } from "@/lib/admin/detail-links"
import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import { isoDayToDate } from "@/lib/date-time"
import { engagementNoteIdSchema } from "@/lib/ids"
import { journalVersion, NO_JOURNAL_VERSION } from "@/lib/record-version"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedCompanyId,
  seedEngagementJournal,
  seedEngagementNote,
  seedGlobex,
  seedInitech,
  seedMissionPhase,
  seedOpportunity,
  seedProject,
  seedWorkstream,
} from "@/testing/prisma"
import type { NonEmptyTables } from "@/testing/test-tables"

import {
  findEngagementForAdmin,
  findEngagementNoteForAdmin,
  findEngagementsForAdmin,
} from "./engagements"

const NOW = new Date("2027-02-01T10:00:00Z")

const ENGAGEMENT_TEST_TABLES: NonEmptyTables = ["Company", "Opportunity", "Project"]

const seedUmbrella = () => seedCompanyId({ slug: "umbrella", name: "Umbrella" })

beforeEach(() => resetDatabase(ENGAGEMENT_TEST_TABLES))

describe("findEngagementsForAdmin", () => {
  it("lists accepted opportunities of every contract in history order", async () => {
    const initech = await seedInitech()
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const umbrella = await seedUmbrella()
    const alternance = await seedAcceptedOpportunity({
      title: "Alternance data",
      contract: "ALTERNANCE",
      clientId: initech,
      startMonth: isoDayToDate("2020-10-01"),
    })
    await seedEngagementJournal(alternance, { endMonth: isoDayToDate("2021-09-01") })
    const cdi = await seedAcceptedOpportunity({
      title: "CDI plateforme",
      contract: "CDI",
      clientId: acme,
      intermediaryId: globex,
      role: "Développeur",
      startMonth: isoDayToDate("2022-04-01"),
    })
    await seedEngagementJournal(cdi, {
      exitRole: "Lead dev",
      endMonth: isoDayToDate("2025-10-01"),
    })
    const mission = await seedAcceptedOpportunity({ title: "Mission refonte", clientId: umbrella })
    await seedMissionPhase(mission, umbrella, {
      startDate: isoDayToDate("2026-01-05"),
      endDate: isoDayToDate("2026-06-30"),
    })
    await seedOpportunity({ title: "Offre perdue", status: "REFUSEE", clientId: acme })

    const rows = await findEngagementsForAdmin(NOW)

    expect(rows.map((row) => row.title)).toEqual([
      "Mission refonte",
      "CDI plateforme",
      "Alternance data",
    ])
    expect(rows[1]).toMatchObject({
      id: cdi,
      company: { id: acme, name: "Acme", logoFilename: null },
      via: "Globex",
      contract: "CDI",
      role: "Développeur",
      journalFields: { exitRole: "Lead dev" },
      period: { start: isoDayToDate("2022-04-01"), end: isoDayToDate("2025-10-31") },
      ongoing: false,
      journal: "to_write",
      missionHref: null,
    })
    expect(rows[0]).toMatchObject({
      period: { start: isoDayToDate("2026-01-05"), end: isoDayToDate("2026-06-30") },
      via: null,
      journal: null,
    })
  })

  it("marks an engagement without end as ongoing and puts one without start last", async () => {
    const acme = await seedCompanyId()
    await seedAcceptedOpportunity({
      title: "Sans début",
      contract: "CDI",
      clientId: acme,
    })
    await seedAcceptedOpportunity({
      title: "En cours",
      contract: "CDI",
      clientId: acme,
      startMonth: isoDayToDate("2026-09-01"),
    })

    const rows = await findEngagementsForAdmin(NOW)

    expect(rows.map((row) => [row.title, row.ongoing])).toEqual([
      ["En cours", true],
      ["Sans début", false],
    ])
  })

  it("gives the follow-up link to a tracked freelance mission only", async () => {
    const umbrella = await seedUmbrella()
    const acme = await seedCompanyId()
    const tracked = await seedAcceptedOpportunity({
      title: "Mission suivie",
      clientId: umbrella,
      startMonth: isoDayToDate("2026-03-01"),
    })
    await seedAcceptedOpportunity({
      title: "CDI",
      contract: "CDI",
      clientId: acme,
      startMonth: isoDayToDate("2025-03-01"),
    })
    await seedAcceptedOpportunity({
      title: "Freelance orphelin",
      startMonth: isoDayToDate("2024-03-01"),
    })

    const rows = await findEngagementsForAdmin(NOW)

    expect(rows.map((row) => [row.title, row.missionHref])).toEqual([
      ["Mission suivie", missionPagePath(umbrella, tracked)],
      ["CDI", null],
      ["Freelance orphelin", null],
    ])
    expect(rows[2]?.company).toBeNull()
  })

  it("attaches client projects whose company is the client or the intermediary", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const initech = await seedInitech()
    const cdi = await seedAcceptedOpportunity({
      contract: "CDI",
      clientId: acme,
      intermediaryId: globex,
    })
    const clientProject = await seedProject(acme, {
      slug: "acme-portal",
      titleFr: "Portail Acme",
      type: "CLIENT",
      status: "PUBLISHED",
    })
    const intermediaryProject = await seedProject(globex, {
      slug: "globex-tool",
      titleFr: "Outil Globex",
      type: "CLIENT",
      status: "DRAFT",
    })
    await seedProject(acme, { slug: "acme-perso", titleFr: "Perso", type: "PERSONAL" })
    await seedProject(initech, { slug: "initech-app", titleFr: "App Initech", type: "CLIENT" })

    const [row] = await findEngagementsForAdmin(NOW)

    expect(row?.id).toBe(cdi)
    expect(row?.projects).toEqual([
      {
        id: intermediaryProject.id,
        title: "Outil Globex",
        status: "DRAFT",
        href: detailHref(ADMIN_PROJECTS_PATH, intermediaryProject.id),
      },
      {
        id: clientProject.id,
        title: "Portail Acme",
        status: "PUBLISHED",
        href: detailHref(ADMIN_PROJECTS_PATH, clientProject.id),
      },
    ])
  })
})

describe("findEngagementForAdmin", () => {
  it("returns no page for an opportunity that is not accepted", async () => {
    const acme = await seedCompanyId()
    const refused = await seedOpportunity({ status: "REFUSEE", clientId: acme })

    const page = await findEngagementForAdmin(refused, NOW)

    expect(page).toBeNull()
  })

  it("reads the journal, its version and its notes, latest first", async () => {
    const acme = await seedCompanyId()
    const cdi = await seedAcceptedOpportunity({
      title: "CDI plateforme",
      contract: "CDI",
      clientId: acme,
      workMode: "HYBRIDE",
      daysPerWeek: 5,
      onSiteDays: 2,
      startMonth: isoDayToDate("2022-04-01"),
      notes: "Offre reçue en mars",
    })
    await seedEngagementJournal(cdi, {
      exitRole: "Lead dev",
      endMonth: isoDayToDate("2025-10-01"),
      details: `${ENGAGEMENT_DETAILS_TEMPLATE}\nRessenti positif`,
    })
    await seedEngagementNote(cdi, { date: isoDayToDate("2025-01-10"), text: "Janvier" })
    await seedEngagementNote(cdi, { date: isoDayToDate("2025-06-02"), text: "Juin" })
    await seedEngagementNote(cdi, { date: isoDayToDate("2025-03-01"), text: "Mars" })
    const stored = await prisma.engagementJournal.findUniqueOrThrow({
      where: { opportunityId: cdi },
    })

    const page = await findEngagementForAdmin(cdi, NOW)

    expect(page).toMatchObject({
      id: cdi,
      workMode: "HYBRIDE",
      startMonth: isoDayToDate("2022-04-01"),
      daysPerWeek: 5,
      onSiteDays: 2,
      journalFields: {
        exitRole: "Lead dev",
        endMonth: isoDayToDate("2025-10-01"),
        details: `${ENGAGEMENT_DETAILS_TEMPLATE}\nRessenti positif`,
      },
      journal: "written",
      version: journalVersion(stored),
      missionCounts: null,
      opportunityHref: detailHref(ADMIN_OPPORTUNITIES_PATH, cdi),
      companyHref: detailHref(ADMIN_COMPANIES_PATH, acme),
    })
    expect(page?.notes.map((note) => note.text)).toEqual(["Juin", "Mars", "Janvier"])
  })

  it("reads an accepted opportunity without journal", async () => {
    const acme = await seedCompanyId()
    const cdi = await seedAcceptedOpportunity({ contract: "CDI", clientId: acme })

    const page = await findEngagementForAdmin(cdi, NOW)

    expect(page).toMatchObject({
      journal: null,
      version: NO_JOURNAL_VERSION,
      journalFields: { exitRole: null, endMonth: null, details: null },
      notes: [],
    })
  })

  it("counts phases, reports and workstreams of a tracked mission", async () => {
    const umbrella = await seedUmbrella()
    const mission = await seedAcceptedOpportunity({ clientId: umbrella })
    const phaseId = await seedMissionPhase(mission, umbrella)
    await seedMissionPhase(mission, umbrella, {
      label: "BDC T2",
      startDate: isoDayToDate("2027-04-01"),
      endDate: isoDayToDate("2027-06-30"),
    })
    await seedActivityReport(mission, phaseId)
    await seedWorkstream(mission)

    const page = await findEngagementForAdmin(mission, NOW)

    expect(page?.missionCounts).toEqual({ phases: 2, activityReports: 1, workstreams: 1 })
    expect(page?.missionHref).toBe(missionPagePath(umbrella, mission))
  })

  it("reads the phases and workstreams of a tracked mission", async () => {
    const umbrella = await seedUmbrella()
    const mission = await seedAcceptedOpportunity({ clientId: umbrella })
    const phaseId = await seedMissionPhase(mission, umbrella)
    await seedActivityReport(mission, phaseId)
    await seedWorkstream(mission)

    const page = await findEngagementForAdmin(mission, NOW)

    expect(page?.followUp?.phases).toMatchObject([
      { label: "BDC T1", consumedDays: 19.5, amount: 36000, status: "A_SIGNER" },
    ])
    expect(page?.followUp?.workstreams).toMatchObject([
      { title: "Refonte du moteur de recherche", status: "BACKLOG" },
    ])
  })

  it("reads no follow-up on an engagement without mission tracking", async () => {
    const acme = await seedCompanyId()
    const cdi = await seedAcceptedOpportunity({ contract: "CDI", clientId: acme })

    const page = await findEngagementForAdmin(cdi, NOW)

    expect(page?.followUp).toBeNull()
  })
})

describe("findEngagementNoteForAdmin", () => {
  it("reads a note with its opportunity", async () => {
    const acme = await seedCompanyId()
    const cdi = await seedAcceptedOpportunity({ contract: "CDI", clientId: acme })
    await seedEngagementJournal(cdi)
    const noteId = await seedEngagementNote(cdi, { text: "Point d'étape" })

    const note = await findEngagementNoteForAdmin(noteId)

    expect(note).toEqual({
      id: noteId,
      date: isoDayToDate("2027-01-04"),
      text: "Point d'étape",
      opportunityId: cdi,
    })
  })

  it("returns null for an unknown note", async () => {
    const note = await findEngagementNoteForAdmin(engagementNoteIdSchema.parse("missing"))

    expect(note).toBeNull()
  })
})
