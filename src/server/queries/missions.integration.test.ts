import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { activityReportIdSchema, missionPhaseIdSchema, type OpportunityId } from "@/lib/ids"
import { missingTools } from "@/lib/missions/activity-reports"
import {
  idOf,
  invoiceOfRank,
  OPTED_OUT_AT,
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedActivityReportDocument,
  seedClientPhase,
  seedCompanyId,
  seedCompanyTool,
  seedContractDocument,
  seedGlobex,
  seedInitech,
  seedMissionPhase,
  seedOpportunity,
  seedPerson,
  seedWorkstream,
  seedWorkstreamEpic,
  seedWorkstreamTask,
  storedRecordVersion,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import {
  findActiveClientsForAdmin,
  findClientMissionsForAdmin,
  findForecastPhasesForAdmin,
  findHomeMissionsForAdmin,
  findMissionRecordLocation,
  findMissionForAdmin,
  findMissionPhaseForAdmin,
  findMissionReportForAdmin,
  findMissionRowsForAdmin,
  findRecipientCandidatesForAdmin,
  findSignedPhasePeriodsForAdmin,
} from "./missions"

const NOW = new Date("2027-02-01T10:00:00Z")

function only<T>(items: readonly T[]): T {
  const [item] = items
  if (item === undefined) throw new Error("Expected one item, got none")
  return item
}

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("findActiveClientsForAdmin", () => {
  it("lists clients with an ongoing mission", async () => {
    const initech = await seedInitech()
    const acme = await seedCompanyId()
    const hooli = await seedCompanyId({ slug: "hooli", name: "Hooli" })
    const umbrella = await seedCompanyId({ slug: "umbrella", name: "Umbrella" })
    const running = await seedAcceptedOpportunity({ clientId: initech })
    await seedMissionPhase(running, initech, {
      startDate: isoDayToDate("2027-01-04"),
      endDate: isoDayToDate("2027-03-31"),
    })
    const finished = await seedAcceptedOpportunity({ clientId: acme })
    await seedMissionPhase(finished, acme, {
      startDate: isoDayToDate("2026-11-02"),
      endDate: isoDayToDate("2027-01-31"),
    })
    await seedAcceptedOpportunity({ clientId: hooli, startMonth: isoDayToDate("2027-02-01") })
    const proposed = await seedOpportunity({ clientId: umbrella })
    await seedMissionPhase(proposed, umbrella, {
      startDate: isoDayToDate("2027-01-04"),
      endDate: isoDayToDate("2027-03-31"),
    })

    const clients = await findActiveClientsForAdmin(NOW)

    expect(clients).toEqual([
      { id: hooli, name: "Hooli", slug: "hooli", logoFilename: null },
      { id: initech, name: "Initech", slug: "initech", logoFilename: null },
    ])
  })

  it("ignores an accepted opportunity without client nor intermediary", async () => {
    const initech = await seedInitech()
    await seedAcceptedOpportunity({ startMonth: isoDayToDate("2027-01-01") })
    await seedAcceptedOpportunity({ clientId: initech, startMonth: isoDayToDate("2027-01-01") })

    const clients = await findActiveClientsForAdmin(NOW)

    expect(clients.map((client) => client.id)).toEqual([initech])
  })

  it("ignores an accepted opportunity under another contract than freelance", async () => {
    const initech = await seedInitech()
    const acme = await seedCompanyId()
    await seedAcceptedOpportunity({
      clientId: acme,
      contract: "CDI",
      startMonth: isoDayToDate("2027-01-01"),
    })
    await seedAcceptedOpportunity({ clientId: initech, startMonth: isoDayToDate("2027-01-01") })

    const clients = await findActiveClientsForAdmin(NOW)

    expect(clients.map((client) => client.id)).toEqual([initech])
  })

  it("counts the intermediary as client of a mission without client", async () => {
    const globex = await seedGlobex()
    await seedAcceptedOpportunity({
      intermediaryId: globex,
      startMonth: isoDayToDate("2027-01-01"),
    })

    const clients = await findActiveClientsForAdmin(NOW)

    expect(clients.map((client) => client.id)).toEqual([globex])
  })
})

describe("findClientMissionsForAdmin", () => {
  it("returns missions with derived phase values", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const initech = await seedInitech()
    const opportunityId = await seedAcceptedOpportunity({
      clientId: acme,
      title: "Plateforme data",
      dailyRate: 600,
    })
    const order = await seedContractDocument(globex, {
      kind: "BON_DE_COMMANDE",
      reference: "BC-0001",
      signedAt: isoDayToDate("2026-12-15"),
    })
    const phaseId = await seedMissionPhase(opportunityId, globex, {
      documentId: order,
      startDate: isoDayToDate("2027-01-04"),
      endDate: isoDayToDate("2027-03-31"),
      dailyRate: 600,
      soldDays: 60,
    })
    await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-01-01"),
      workedDays: 19.5,
    })
    await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-02-01"),
      workedDays: 20,
    })
    const framework = await seedContractDocument(globex, { kind: "CONTRAT_CADRE" })
    const nda = await seedContractDocument(acme, { kind: "ACCORD_CONFIDENTIALITE" })
    await seedContractDocument(initech, { kind: "CONTRAT" })

    const missions = await findClientMissionsForAdmin(acme, NOW)

    expect(missions).toMatchObject([
      {
        id: opportunityId,
        title: "Plateforme data",
        client: { id: acme, name: "Acme" },
        intermediary: null,
        ongoing: true,
        phases: [
          {
            id: phaseId,
            contractor: { id: globex, name: "Globex" },
            document: { id: order, reference: "BC-0001" },
            amount: 36000,
            consumedDays: 39.5,
            status: "EN_COURS",
          },
        ],
        activityReports: [{ workedDays: 20 }, { workedDays: 19.5 }],
      },
    ])
    const [mission] = missions
    expect(mission?.documents.map((document) => document.id).toSorted()).toEqual(
      [order, framework, nda].toSorted(),
    )
    expect(only(mission?.phases ?? []).version).toBe(
      await storedRecordVersion(prisma.missionPhase.findUniqueOrThrow({ where: { id: phaseId } })),
    )
  })

  it("lists the missions of an intermediary without client", async () => {
    const globex = await seedGlobex()
    const opportunityId = await seedAcceptedOpportunity({ intermediaryId: globex })

    const missions = await findClientMissionsForAdmin(globex, NOW)

    expect(missions.map((mission) => mission.id)).toEqual([opportunityId])
  })

  it("lists expected and missing tools of a report", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme })
    const phaseId = await seedMissionPhase(opportunityId, globex)
    const timesheet = await seedCompanyTool(acme, "Timesheet", 1, "TEMPS")
    const portal = await seedCompanyTool(globex, "Portail", 1)
    const reportId = await seedActivityReport(opportunityId, phaseId)
    await seedActivityReportDocument(reportId, timesheet, { toolName: "Timesheet" })

    const mission = only(await findClientMissionsForAdmin(acme, NOW))

    const report = only(mission.activityReports)
    expect(report.expectedTools).toEqual([
      { id: timesheet, name: "Timesheet", kind: "TEMPS", companyId: acme, companyName: "Acme" },
      { id: portal, name: "Portail", kind: "AUTRE", companyId: globex, companyName: "Globex" },
    ])
    expect(report.documents).toMatchObject([{ toolId: timesheet, toolName: "Timesheet" }])
    expect(missingTools(report.expectedTools, report.documents).map((tool) => tool.id)).toEqual([
      portal,
    ])
  })

  it("lists the tools a mission expects from its client and its phase co-contractors, without a CRA", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const initech = await seedInitech()
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme })
    await seedMissionPhase(opportunityId, globex, {
      startDate: isoDayToDate("2027-01-04"),
      endDate: isoDayToDate("2027-01-31"),
    })
    await seedMissionPhase(opportunityId, acme, {
      startDate: isoDayToDate("2027-02-01"),
      endDate: isoDayToDate("2027-02-28"),
    })
    const portal = await seedCompanyTool(globex, "Portail", 1)
    const timesheet = await seedCompanyTool(acme, "Timesheet", 1, "TEMPS")
    await seedCompanyTool(initech, "Autre", 1)

    const mission = only(await findClientMissionsForAdmin(acme, NOW))

    expect(mission.activityReports).toEqual([])
    expect(mission.expectedTools).toEqual([
      { id: timesheet, name: "Timesheet", kind: "TEMPS", companyId: acme, companyName: "Acme" },
      { id: portal, name: "Portail", kind: "AUTRE", companyId: globex, companyName: "Globex" },
    ])
  })

  it("expects no tool from a mission whose companies declare none", async () => {
    const acme = await seedCompanyId()
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme })
    await seedMissionPhase(opportunityId, acme)

    const mission = only(await findClientMissionsForAdmin(acme, NOW))

    expect(mission.expectedTools).toEqual([])
  })

  it("lists the recipients of a report with their company", async () => {
    const acme = await seedCompanyId()
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme })
    const phaseId = await seedMissionPhase(opportunityId, acme)
    const reportId = await seedActivityReport(opportunityId, phaseId)
    const person = await seedPerson(
      { name: "Jane Doe", companyId: acme },
      { lead: false, contact: true },
    )
    await prisma.activityReport.update({
      where: { id: reportId },
      data: { recipients: { connect: { id: person.id } } },
    })

    const mission = only(await findClientMissionsForAdmin(acme, NOW))

    expect(only(mission.activityReports).recipients).toEqual([
      expect.objectContaining({
        id: idOf(person),
        name: "Jane Doe",
        companyName: "Acme",
        optedOut: false,
      }),
    ])
  })
})

describe("invoices of a mission", () => {
  const seedDirectMission = () => seedClientPhase({ intermediaryId: null })

  it("reads invoice numbers per phase and the invoice of each report", async () => {
    const { acme, opportunityId, phaseId, invoice } = await seedDirectMission()
    await seedActivityReport(opportunityId, phaseId)
    await seedActivityReport(opportunityId, phaseId, { month: isoDayToDate("2027-02-01") })
    await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-03-01"),
      sentAt: isoDayToDate("2027-03-31"),
    })
    const second = await invoice(invoiceOfRank(2))
    const first = await invoice(invoiceOfRank(1))

    const mission = only(await findClientMissionsForAdmin(acme, NOW))

    expect(only(mission.phases).invoices).toEqual([
      { id: first, number: "F202701-1" },
      { id: second, number: "F202702-2" },
    ])
    expect(
      mission.activityReports.map(({ invoice, toInvoice }) => ({ invoice, toInvoice })),
    ).toEqual([
      { invoice: null, toInvoice: true },
      { invoice: { id: second, number: "F202702-2" }, toInvoice: false },
      { invoice: { id: first, number: "F202701-1" }, toInvoice: false },
    ])
  })

  it("sums the invoiced total of a mission", async () => {
    const { acme, invoice } = await seedDirectMission()
    await invoice(invoiceOfRank(1))
    await invoice({ ...invoiceOfRank(2), unit: "HEURE", quantity: 30.25 })

    const mission = only(await findClientMissionsForAdmin(acme, NOW))

    expect(mission.billedHtCents).toBe(1429273)
  })

  it("leaves the invoiced total empty without invoice, even with a sent report", async () => {
    const { acme, opportunityId, phaseId } = await seedDirectMission()
    await seedActivityReport(opportunityId, phaseId, { sentAt: isoDayToDate("2027-01-31") })

    const mission = only(await findClientMissionsForAdmin(acme, NOW))

    expect(mission.billedHtCents).toBeNull()
  })
})

describe("findRecipientCandidatesForAdmin", () => {
  it("limits candidates to non-opposed contacts of the companies of the mission", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const initech = await seedInitech()
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme })
    await seedMissionPhase(opportunityId, globex)
    const contact = { lead: false, contact: true }
    const clientContact = await seedPerson({ name: "Ann Client", companyId: acme }, contact)
    const contractorContact = await seedPerson({ name: "Bob Esn", companyId: globex }, contact)
    await seedPerson({ name: "Carl Lead", companyId: acme })
    await seedPerson({ name: "Dina Opposed", companyId: acme, optedOutAt: OPTED_OUT_AT }, contact)
    await seedPerson({ name: "Eve Elsewhere", companyId: initech }, contact)

    const candidates = await findRecipientCandidatesForAdmin(opportunityId)

    expect(candidates).toEqual([
      { id: idOf(clientContact), name: "Ann Client", companyName: "Acme", optedOut: false },
      { id: idOf(contractorContact), name: "Bob Esn", companyName: "Globex", optedOut: false },
    ])
  })
})

describe("findHomeMissionsForAdmin", () => {
  it("returns accepted missions with their home aggregates", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme, intermediaryId: globex })
    const phaseId = await seedMissionPhase(opportunityId, globex)
    await seedActivityReport(opportunityId, phaseId, { month: isoDayToDate("2027-01-01") })
    await seedActivityReport(opportunityId, phaseId, {
      month: isoDayToDate("2027-02-01"),
      workedDays: 20,
    })
    const running = await seedWorkstream(opportunityId, { status: "EN_COURS" })
    await seedWorkstream(opportunityId, { status: "BACKLOG" })
    await prisma.workstreamOpenPoint.createMany({
      data: [
        { workstreamId: running, text: "Accès au dépôt", openedOn: isoDayToDate("2027-01-10") },
        {
          workstreamId: running,
          text: "Choix du moteur",
          openedOn: isoDayToDate("2027-01-11"),
          resolvedOn: isoDayToDate("2027-01-20"),
        },
      ],
    })

    const missions = await findHomeMissionsForAdmin(NOW)

    const mission = only(missions)
    expect(mission).toMatchObject({
      opportunityId,
      ongoing: true,
      company: { id: acme, name: "Acme" },
      via: "via Globex",
      inProgressWorkstreams: 1,
      openPoints: 1,
    })
    expect(mission.phases.map((phase) => phase.consumedDays)).toEqual([39.5])
    expect(mission.reports).toHaveLength(2)
  })

  it("shows the intermediary as company when it stands alone", async () => {
    const globex = await seedGlobex()
    await seedAcceptedOpportunity({ intermediaryId: globex })

    const missions = await findHomeMissionsForAdmin(NOW)

    expect(only(missions)).toMatchObject({
      company: { id: globex, name: "Globex" },
      via: null,
    })
  })

  it("leaves out a mission without client nor intermediary", async () => {
    await seedAcceptedOpportunity({ startMonth: isoDayToDate("2027-01-01") })

    const missions = await findHomeMissionsForAdmin(NOW)

    expect(missions).toEqual([])
  })
})

describe("findMissionRowsForAdmin", () => {
  it("lists accepted missions with their ongoing flag", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const initech = await seedInitech()
    const accepted = await seedAcceptedOpportunity({ clientId: acme, intermediaryId: globex })
    await seedMissionPhase(accepted, globex)
    await seedOpportunity({ clientId: initech, status: "EN_PROCESS" })
    await seedAcceptedOpportunity({ title: "Sans entreprise" })

    const rows = await findMissionRowsForAdmin(NOW)

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      id: accepted,
      client: { id: acme, name: "Acme" },
      intermediary: { id: globex, name: "Globex" },
      ongoing: true,
    })
  })
})

describe("findMissionForAdmin", () => {
  it("reads a mission by id and refuses an opportunity that is not accepted", async () => {
    const acme = await seedCompanyId()
    const initech = await seedInitech()
    const accepted = await seedAcceptedOpportunity({ clientId: acme })
    const process = await seedOpportunity({ clientId: initech, status: "EN_PROCESS" })

    const mission = await findMissionForAdmin(accepted, NOW)
    const refused = await findMissionForAdmin(process, NOW)

    expect(mission).toMatchObject({ id: accepted, client: { id: acme } })
    expect(refused).toBeNull()
  })
})

describe("findMissionPhaseForAdmin and findMissionReportForAdmin", () => {
  it("reads a phase and a report with the id of their mission", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme })
    const phaseId = await seedMissionPhase(opportunityId, globex)
    const reportId = await seedActivityReport(opportunityId, phaseId)

    const phase = await findMissionPhaseForAdmin(phaseId, NOW)
    const report = await findMissionReportForAdmin(reportId, NOW)

    expect(phase).toMatchObject({ id: phaseId, opportunityId })
    expect(report).toMatchObject({ id: reportId, opportunityId })
  })

  it("returns null for an unknown phase or report", async () => {
    const phase = await findMissionPhaseForAdmin(missionPhaseIdSchema.parse("missing"), NOW)
    const report = await findMissionReportForAdmin(activityReportIdSchema.parse("missing"), NOW)

    expect(phase).toBeNull()
    expect(report).toBeNull()
  })
})

describe("findMissionRecordLocation", () => {
  it("locates every mission record", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme, intermediaryId: globex })
    const phaseId = await seedMissionPhase(opportunityId, globex)
    const reportId = await seedActivityReport(opportunityId, phaseId)
    const workstreamId = await seedWorkstream(opportunityId)
    const taskId = await seedWorkstreamTask(workstreamId, { label: "Indexer" })
    const epicId = await seedWorkstreamEpic(workstreamId)
    const openPoint = await prisma.workstreamOpenPoint.create({
      data: { workstreamId, text: "Quota ?", openedOn: isoDayToDate("2027-01-05") },
    })
    const note = await prisma.workstreamNote.create({
      data: { workstreamId, text: "Point client", date: isoDayToDate("2027-01-06") },
    })
    const onMission = { companyId: acme, opportunityId, tab: "mission" } as const

    const locations = await Promise.all([
      findMissionRecordLocation("mission", opportunityId),
      findMissionRecordLocation("phase", phaseId),
      findMissionRecordLocation("activity-report", reportId),
      findMissionRecordLocation("workstream", workstreamId),
      findMissionRecordLocation("workstream-task", taskId),
      findMissionRecordLocation("workstream-epic", epicId),
      findMissionRecordLocation("workstream-open-point", openPoint.id),
      findMissionRecordLocation("workstream-note", note.id),
    ])

    expect(locations).toEqual([
      { ...onMission, detailId: null },
      { ...onMission, detailId: null },
      { ...onMission, tab: "reports", detailId: reportId },
      { ...onMission, detailId: workstreamId },
      { ...onMission, detailId: workstreamId },
      { ...onMission, detailId: workstreamId },
      { ...onMission, detailId: workstreamId },
      { ...onMission, detailId: workstreamId },
    ])
  })

  it("locates a contract document by its phase, else by a mission of its company", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const attached = await seedContractDocument(globex)
    const loose = await seedContractDocument(globex)
    const opportunityId = await seedAcceptedOpportunity({ clientId: acme })
    await seedMissionPhase(opportunityId, globex, { documentId: attached })
    const hooli = await seedCompanyId({ slug: "hooli", name: "Hooli" })
    const withoutMission = await seedContractDocument(hooli)

    const locations = await Promise.all([
      findMissionRecordLocation("contract-document", attached),
      findMissionRecordLocation("contract-document", loose),
      findMissionRecordLocation("contract-document", withoutMission),
    ])

    const onMission = { companyId: acme, opportunityId, tab: "mission", detailId: null }
    expect(locations).toEqual([onMission, onMission, null])
  })

  it("locates a mission without client through its intermediary", async () => {
    const globex = await seedGlobex()
    const opportunityId = await seedAcceptedOpportunity({ intermediaryId: globex })

    const location = await findMissionRecordLocation("mission", opportunityId)

    expect(location).toEqual({
      companyId: globex,
      opportunityId,
      tab: "mission",
      detailId: null,
    })
  })

  it("returns null for an unknown record", async () => {
    const location = await findMissionRecordLocation("workstream", "missing")

    expect(location).toBeNull()
  })

  it("returns null for a record of a non-accepted opportunity", async () => {
    const acme = await seedCompanyId()
    const opportunityId = await seedOpportunity({ clientId: acme })

    const location = await findMissionRecordLocation("mission", opportunityId)

    expect(location).toBeNull()
  })

  it("returns null for a record of a mission without client nor intermediary", async () => {
    const opportunityId = await seedAcceptedOpportunity()

    const location = await findMissionRecordLocation("mission", opportunityId)

    expect(location).toBeNull()
  })
})

describe("findSignedPhasePeriodsForAdmin", () => {
  it("lists signed phases of every mission", async () => {
    const acme = await seedCompanyId()
    const signed = await seedContractDocument(acme, { signedAt: isoDayToDate("2026-12-15") })
    const unsigned = await seedContractDocument(acme)
    const first = await seedAcceptedOpportunity({ clientId: acme })
    const second = await seedAcceptedOpportunity({ clientId: acme })
    const lost = await seedOpportunity({ clientId: acme, contract: "FREELANCE" })
    const phase = (opportunityId: OpportunityId, documentId: string | null, start: string) =>
      seedMissionPhase(opportunityId, acme, {
        documentId,
        startDate: isoDayToDate(start),
        endDate: isoDayToDate("2027-06-30"),
      })
    await phase(first, signed, "2027-01-04")
    await phase(second, signed, "2027-02-01")
    await phase(first, unsigned, "2027-03-01")
    await phase(second, null, "2027-04-01")
    await phase(lost, signed, "2027-05-03")

    const periods = await findSignedPhasePeriodsForAdmin()

    expect(periods).toEqual([
      { startDate: isoDayToDate("2027-01-04"), endDate: isoDayToDate("2027-06-30") },
      { startDate: isoDayToDate("2027-02-01"), endDate: isoDayToDate("2027-06-30") },
    ])
  })
})

describe("findForecastPhasesForAdmin", () => {
  it("lists the phases of every accepted freelance mission with their client", async () => {
    const acme = await seedCompanyId()
    const globex = await seedGlobex()
    const initech = await seedInitech()
    const signed = await seedContractDocument(globex, { signedAt: isoDayToDate("2026-12-15") })
    const withClient = await seedAcceptedOpportunity({ clientId: acme, intermediaryId: globex })
    const throughIntermediary = await seedAcceptedOpportunity({ intermediaryId: initech })
    const withoutCompany = await seedAcceptedOpportunity()
    const lost = await seedOpportunity({ clientId: acme, contract: "FREELANCE" })
    const employment = await seedAcceptedOpportunity({ clientId: acme, contract: "CDI" })
    const phase = (opportunityId: OpportunityId, start: string, documentId?: string) =>
      seedMissionPhase(opportunityId, globex, {
        documentId,
        startDate: isoDayToDate(start),
        endDate: isoDayToDate("2027-06-30"),
        dailyRate: 650,
        soldDays: 40.5,
      })
    await phase(withClient, "2027-01-04", signed)
    await phase(throughIntermediary, "2027-02-01")
    await phase(withoutCompany, "2027-03-01")
    await phase(lost, "2027-04-01")
    await phase(employment, "2027-05-03")

    const phases = await findForecastPhasesForAdmin()

    expect(phases.map(({ client, ...read }) => ({ ...read, client: client?.name }))).toEqual(
      [
        { missionId: withClient, start: "2027-01-04", client: "Acme" },
        { missionId: throughIntermediary, start: "2027-02-01", client: "Initech" },
        { missionId: withoutCompany, start: "2027-03-01", client: "Globex" },
      ].map(({ missionId, start, client }) => ({
        missionId,
        client,
        startDate: isoDayToDate(start),
        endDate: isoDayToDate("2027-06-30"),
        dailyRate: 650,
        soldDays: 40.5,
      })),
    )
  })
})
