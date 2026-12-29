import { beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

const { childLog } = vi.hoisted(() => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  // Même espion à chaque niveau : mcpLoggerFor enchaîne .child({ domain, keyId }) sur le logger de la requête
  log.child.mockReturnValue(log)
  return { childLog: log }
})
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => childLog), warn: vi.fn() } }))
vi.mock("@/lib/r2", () => ({
  adminR2: { send: vi.fn() },
  R2_ADMIN_BUCKET: "test-admin-bucket",
}))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))

import { revalidatePath } from "next/cache"

import { dateColumnIsoDay, isoDayToDate, zonedIsoDay } from "@/lib/date-time"
import { logger } from "@/lib/logger"
import { MISSION_ENTITIES } from "@/lib/missions/record-links"
import { WORKSTREAM_DETAILS_TEMPLATE } from "@/lib/missions/workstreams"
import { adminR2 } from "@/lib/r2"
import { ASSISTANT_ENTITIES } from "@/lib/schemas/assistant"
import { deleteArgs, jsonOf, setupMcpSession, textOf } from "@/testing/mcp"
import {
  OPTED_OUT_AT,
  prisma,
  resetDatabase,
  seedActivityReport,
  seedActivityReportDocument,
  seedClientMission,
  seedCompanyId,
  seedContractDocument,
  seedInvoice,
  seedMissionPhase,
  seedOpportunity,
  seedPerson,
  seedWorkstream,
  seedWorkstreamEpic,
  seedWorkstreamTask,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"
import { deletedKeys } from "@/testing/upload"

import { CRM_ENTITY_NAMES } from "@/server/mcp/crm/registry"

import { MISSIONS_ENTITY_NAMES } from "./registry"

const { call, client } = setupMcpSession("missions")

beforeEach(async () => {
  await resetDatabase([...MISSION_TEST_TABLES, "McpUploadTicket"])
  vi.mocked(adminR2.send)
    .mockReset()
    .mockResolvedValue({} as never)
  vi.mocked(logger.warn).mockReset()
})

// Acme cliente via Globex, avec une phase BDC T1 de janvier à mars 2027, et Initech en process.
async function seedMission() {
  const {
    acme,
    globex: globexId,
    opportunityId: missionId,
  } = await seedClientMission({ title: "Plateforme data" })
  const initech = await seedCompanyId({ slug: "initech", name: "Initech" })
  const phaseId = await seedMissionPhase(missionId, globexId)
  const initechOpportunityId = await seedOpportunity({
    clientId: initech,
    status: "EN_PROCESS",
    title: "Refonte du site",
  })
  return { acme, globexId, missionId, phaseId, initechOpportunityId }
}

const WEEK_9 = "## Semaine 9 : 01 au 05/03\n\n- Neuvième\n\n"
const WEEK_10 = "## Semaine 10 : 08 au 12/03\n\n- Dixième\n\n"
const MARCH_CONTENT = `# 🗓️ Présence\n\nRécap : \n\n# 📅 Prestations réalisées\n\n${WEEK_9}${WEEK_10}# 📈 Avancement\n\n# 🙋 Points & besoins\n`

describe("missions_search and missions_fetch", () => {
  it("finds an accepted mission by its client and ignores other opportunities", async () => {
    const { missionId } = await seedMission()

    const result = await call("missions_search", { query: "acme" })

    expect(jsonOf(result)).toEqual({
      results: [
        { entity: "mission", id: missionId, label: "Plateforme data", hint: "Acme · via Globex" },
      ],
    })
    expect(textOf(await call("missions_search", { query: "refonte" }))).not.toContain("Initech")
    expect(jsonOf(await call("missions_search", { query: "refonte" }))).toEqual({ results: [] })
  })

  it("fetches a mission with its phases, workstreams and reports", async () => {
    const { missionId, phaseId } = await seedMission()
    await seedWorkstream(missionId)
    await seedActivityReport(missionId, phaseId, { month: isoDayToDate("2027-01-01") })

    const result = await call("missions_fetch", { entity: "mission", id: missionId })

    expect(jsonOf(result)).toMatchObject({
      id: missionId,
      client: { name: "Acme" },
      intermediary: { name: "Globex" },
      phases: [{ id: phaseId, label: "BDC T1", startDate: "2027-01-04", endDate: "2027-03-31" }],
      workstreams: [{ title: "Refonte du moteur de recherche" }],
      reports: [{ month: "2027-01", workedDays: 19.5, sentAt: null }],
    })
  })

  it("refuses to create a mission and points to the CRM", async () => {
    const result = await call("missions_create", { entity: "mission", data: { title: "x" } })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("crm_update")
  })
})

describe("missions_query", () => {
  it("lists the phases and the reports of a mission and requires its id", async () => {
    const { missionId, phaseId } = await seedMission()
    await seedActivityReport(missionId, phaseId)

    const phases = await call("missions_query", {
      entity: "phase",
      filters: { missionId },
    })
    const reports = await call("missions_query", {
      entity: "activity-report",
      filters: { missionId },
    })
    const withoutMission = await call("missions_query", { entity: "phase" })

    expect(jsonOf(phases)).toMatchObject({ total: 1, rows: [{ id: phaseId }] })
    expect(jsonOf(reports)).toMatchObject({ total: 1, rows: [{ month: "2027-01" }] })
    expect(withoutMission.isError).toBe(true)
    expect(textOf(withoutMission)).toContain("filters")
  })
})

describe("phases", () => {
  const nextPhase = (missionId: string, contractorId: string) => ({
    missionId,
    label: "BDC T2",
    contractorId,
    startDate: "2027-04-01",
    endDate: "2027-06-30",
    dailyRate: 650,
    soldDays: 60,
  })

  it("creates a phase and patches its daily rate without version", async () => {
    const { missionId, globexId } = await seedMission()

    const created = await call("missions_create", {
      entity: "phase",
      data: nextPhase(missionId, globexId),
    })
    const { id } = jsonOf(created) as { id: string }
    const updated = await call("missions_update", {
      entity: "phase",
      id,
      fields: { dailyRate: 700 },
    })

    expect(updated.isError).toBeFalsy()
    expect(await prisma.missionPhase.findUniqueOrThrow({ where: { id } })).toMatchObject({
      label: "BDC T2",
      dailyRate: 700,
      soldDays: 60,
    })
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout")
  })

  it("detaches the document of a phase with null", async () => {
    const { missionId, globexId } = await seedMission()
    const documentId = await seedContractDocument(globexId)
    const phaseId = await seedMissionPhase(missionId, globexId, {
      label: "BDC T2",
      startDate: isoDayToDate("2027-04-01"),
      endDate: isoDayToDate("2027-06-30"),
      documentId,
    })

    const result = await call("missions_update", {
      entity: "phase",
      id: phaseId,
      fields: { documentId: null },
    })

    expect(result.isError).toBeFalsy()
    expect(
      (await prisma.missionPhase.findUniqueOrThrow({ where: { id: phaseId } })).documentId,
    ).toBeNull()
  })

  it("reports an overlapping phase with a hint", async () => {
    const { missionId, globexId } = await seedMission()

    const result = await call("missions_create", {
      entity: "phase",
      data: { ...nextPhase(missionId, globexId), startDate: "2027-02-01", endDate: "2027-02-28" },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("phase_overlap")
    expect(textOf(result)).toContain("missions_fetch")
  })
})

describe("contract documents", () => {
  it("records an amendment and attaches it to the phase it opens", async () => {
    const { missionId, globexId } = await seedMission()

    const created = await call("missions_create", {
      entity: "contract-document",
      data: {
        companyId: globexId,
        kind: "AVENANT",
        reference: "AV-0002",
        signedAt: "2027-03-15",
      },
    })
    const { id: documentId } = jsonOf(created) as { id: string }
    const phase = await call("missions_create", {
      entity: "phase",
      data: {
        missionId,
        label: "Avenant 2",
        contractorId: globexId,
        startDate: "2027-04-01",
        endDate: "2027-06-30",
        dailyRate: 650,
        soldDays: 60,
        documentId,
      },
    })
    const fetched = await call("missions_fetch", { entity: "contract-document", id: documentId })

    expect([created.isError, phase.isError]).toEqual([undefined, undefined])
    expect(jsonOf(fetched)).toEqual({
      id: documentId,
      company: { id: globexId, name: "Globex" },
      kind: "AVENANT",
      reference: "AV-0002",
      signedAt: "2027-03-15",
      fileName: null,
    })
    expect(
      (await prisma.missionPhase.findFirstOrThrow({ where: { label: "Avenant 2" } })).documentId,
    ).toBe(documentId)
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout")
  })

  it("lists the documents of a mission, attached to a phase or not", async () => {
    const { acme, globexId, missionId, phaseId } = await seedMission()
    const attached = await seedContractDocument(globexId, { reference: "BC-0001" })
    await prisma.missionPhase.update({ where: { id: phaseId }, data: { documentId: attached } })
    const loose = await seedContractDocument(acme, { kind: "ACCORD_CONFIDENTIALITE" })
    await seedContractDocument(await seedCompanyId({ slug: "hooli", name: "Hooli" }))

    const result = await call("missions_query", {
      entity: "contract-document",
      filters: { missionId },
    })

    expect(jsonOf(result)).toMatchObject({
      total: 2,
      rows: [
        { id: loose, company: { name: "Acme" } },
        { id: attached, company: { name: "Globex" }, reference: "BC-0001" },
      ],
    })
  })

  it("patches the signing day of a document and keeps its other fields", async () => {
    const { globexId } = await seedMission()
    const id = await seedContractDocument(globexId, { kind: "AVENANT", reference: "AV-0002" })

    const result = await call("missions_update", {
      entity: "contract-document",
      id,
      fields: { signedAt: "2027-03-15" },
    })

    expect(result.isError).toBeFalsy()
    expect(await prisma.contractDocument.findUniqueOrThrow({ where: { id } })).toMatchObject({
      kind: "AVENANT",
      reference: "AV-0002",
      signedAt: isoDayToDate("2027-03-15"),
    })
  })

  it("names the tool that finds the company of a document", async () => {
    const result = await call("missions_create", {
      entity: "contract-document",
      data: { companyId: "0198a000-0000-7000-8000-000000000000", kind: "AVENANT" },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("crm_search")
    expect(await prisma.contractDocument.count()).toBe(0)
  })
})

describe("activity reports", () => {
  it("tells the invoiced report from the one still to invoice", async () => {
    const { missionId, globexId, phaseId } = await seedMission()
    const sentAt = isoDayToDate("2027-03-02")
    await seedActivityReport(missionId, phaseId, { sentAt })
    await seedActivityReport(missionId, phaseId, { month: isoDayToDate("2027-02-01"), sentAt })
    const invoiceId = await seedInvoice({
      opportunityId: missionId,
      phaseId,
      contractorId: globexId,
    })

    const result = await call("missions_query", {
      entity: "activity-report",
      filters: { missionId },
    })

    expect(jsonOf(result)).toMatchObject({
      rows: [
        { month: "2027-01", invoice: { id: invoiceId, number: "F202701-1" }, toInvoice: false },
        { month: "2027-02", invoice: null, toInvoice: true },
      ],
    })
  })

  it("patches a report with its recipients in one call", async () => {
    const { acme, missionId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(missionId, phaseId)
    const contact = await seedPerson(
      { name: "Jane Doe", companyId: acme },
      { lead: false, contact: true },
    )

    const result = await call("missions_update", {
      entity: "activity-report",
      id: reportId,
      fields: { workedDays: 18, recipientIds: [contact.id] },
    })

    expect(result.isError).toBeFalsy()
    const stored = await prisma.activityReport.findUniqueOrThrow({
      where: { id: reportId },
      select: { workedDays: true, recipients: { select: { id: true } } },
    })
    expect(stored).toEqual({ workedDays: 18, recipients: [{ id: contact.id }] })
  })

  it("replaces one week of a report content", async () => {
    const { missionId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(missionId, phaseId, {
      month: isoDayToDate("2027-03-01"),
      content: MARCH_CONTENT,
    })

    const result = await call("missions_update", {
      entity: "activity-report",
      id: reportId,
      fields: { reportSection: { heading: "Semaine 10 : 08 au 12/03", content: "- Remplacée" } },
    })

    expect(result.isError).toBeFalsy()
    const { content } = await prisma.activityReport.findUniqueOrThrow({ where: { id: reportId } })
    expect(content).toContain(WEEK_9)
    expect(content).toContain("## Semaine 10 : 08 au 12/03\n\n- Remplacée\n")
    expect(content).not.toContain("- Dixième")
  })

  it("refuses to unsend a sent report, which an agent could then delete", async () => {
    const { missionId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(missionId, phaseId, {
      sentAt: isoDayToDate("2027-02-02"),
    })

    const result = await call("missions_update", {
      entity: "activity-report",
      id: reportId,
      fields: { sentAt: null },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("sent")
    const stored = await prisma.activityReport.findUniqueOrThrow({ where: { id: reportId } })
    expect(stored.sentAt).not.toBeNull()
  })

  it.each([
    ["its worked days", { workedDays: 18 }],
    ["its content", { content: "Réécrit" }],
    ["its sending day", { sentAt: "2027-04-01" }],
    ["one of its sections", { reportSection: { heading: "Avancement", content: "- Réécrit" } }],
  ])("refuses to change a sent report by %s", async (_label, fields) => {
    const { missionId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(missionId, phaseId, {
      month: isoDayToDate("2027-03-01"),
      content: MARCH_CONTENT,
      sentAt: isoDayToDate("2027-04-02"),
    })

    const result = await call("missions_update", {
      entity: "activity-report",
      id: reportId,
      fields,
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("sent")
    expect(
      await prisma.activityReport.findUniqueOrThrow({ where: { id: reportId } }),
    ).toMatchObject({
      workedDays: 19.5,
      content: MARCH_CONTENT,
      sentAt: isoDayToDate("2027-04-02"),
    })
  })

  it("shows a recipient who opted out by its id alone", async () => {
    const { missionId, phaseId } = await seedMission()
    const person = await seedPerson(
      { name: null, email: "jane.doe@example.com", optedOutAt: OPTED_OUT_AT },
      { lead: false, contact: false },
    )
    const reportId = await seedActivityReport(missionId, phaseId, {
      sentAt: isoDayToDate("2027-02-02"),
      recipients: { connect: { id: person.id } },
    })

    const result = await call("missions_fetch", { entity: "activity-report", id: reportId })

    expect(jsonOf(result)).toMatchObject({
      recipients: [{ id: person.id, name: null, optedOut: true }],
    })
    expect(textOf(result)).not.toContain("jane.doe@example.com")
  })

  it("refuses to change the recipients of a sent report", async () => {
    const { acme, missionId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(missionId, phaseId, {
      sentAt: isoDayToDate("2027-02-02"),
    })
    const contact = await seedPerson(
      { name: "Jane Doe", companyId: acme },
      { lead: false, contact: true },
    )

    const result = await call("missions_update", {
      entity: "activity-report",
      id: reportId,
      fields: { recipientIds: [contact.id] },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("sent")
    const stored = await prisma.activityReport.findUniqueOrThrow({
      where: { id: reportId },
      select: { recipients: { select: { id: true } } },
    })
    expect(stored.recipients).toEqual([])
  })

  it("keeps every registry entity openable from the admin thread", () => {
    expect([...MISSIONS_ENTITY_NAMES].sort()).toEqual([...MISSION_ENTITIES].sort())
  })

  it("keeps every entity name publishable to the assistant", () => {
    const publishable: readonly string[] = ASSISTANT_ENTITIES

    expect(
      [...MISSIONS_ENTITY_NAMES, ...CRM_ENTITY_NAMES].filter((name) => !publishable.includes(name)),
    ).toEqual([])
  })

  it("refuses an unknown section", async () => {
    const { missionId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(missionId, phaseId, {
      month: isoDayToDate("2027-03-01"),
      content: MARCH_CONTENT,
    })

    const result = await call("missions_update", {
      entity: "activity-report",
      id: reportId,
      fields: { reportSection: { heading: "Inconnue", content: "x" } },
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("reportSection.heading")
  })

  it("refuses a report section sent with another field", async () => {
    const { missionId, phaseId } = await seedMission()
    const reportId = await seedActivityReport(missionId, phaseId, {
      month: isoDayToDate("2027-03-01"),
      content: MARCH_CONTENT,
    })

    const result = await call("missions_update", {
      entity: "activity-report",
      id: reportId,
      fields: { reportSection: { heading: "Semaine 10", content: "x" }, workedDays: 10 },
    })

    expect(result.isError).toBe(true)
    const stored = await prisma.activityReport.findUniqueOrThrow({ where: { id: reportId } })
    expect(stored).toMatchObject({ content: MARCH_CONTENT, workedDays: 19.5 })
  })
})

describe("workstreams", () => {
  const WORKSTREAM_DATA = {
    title: "Refonte du moteur de recherche",
    priority: "HAUTE",
    types: ["ARCHITECTURE"],
  }

  const createWorkstream = async (missionId: string, data: Record<string, unknown> = {}) => {
    const created = await call("missions_create", {
      entity: "workstream",
      data: { missionId, ...WORKSTREAM_DATA, ...data },
    })
    return { created, id: (jsonOf(created) as { id: string }).id }
  }

  it("creates a workstream with the details template and refuses one without type", async () => {
    const { missionId } = await seedMission()

    const withoutType = await call("missions_create", {
      entity: "workstream",
      data: { missionId, title: "Sans type", priority: "HAUTE" },
    })
    const { id } = await createWorkstream(missionId)

    expect(withoutType.isError).toBe(true)
    expect(textOf(withoutType)).toContain("types")
    const stored = await prisma.workstream.findUniqueOrThrow({ where: { id } })
    expect(stored).toMatchObject({ status: "BACKLOG", details: WORKSTREAM_DETAILS_TEMPLATE })
  })

  it("keeps the details sent with a workstream and creates one without details for null", async () => {
    const { missionId } = await seedMission()

    const own = await createWorkstream(missionId, { details: "# Mon contexte\n\nTexte." })
    const none = await createWorkstream(missionId, { details: null })

    const stored = await prisma.workstream.findMany({
      where: { id: { in: [own.id, none.id] } },
    })
    expect(stored.find(({ id }) => id === own.id)?.details).toBe("# Mon contexte\n\nTexte.")
    expect(stored.find(({ id }) => id === none.id)?.details).toBeNull()
  })

  it("finds a workstream by its title", async () => {
    const { missionId } = await seedMission()
    const { id } = await createWorkstream(missionId)

    const result = await call("missions_search", { query: "moteur", entities: ["workstream"] })

    expect(jsonOf(result)).toMatchObject({
      results: [{ entity: "workstream", id, label: "Refonte du moteur de recherche" }],
    })
  })

  it("moves a workstream to another status without version", async () => {
    const { missionId } = await seedMission()
    const { id } = await createWorkstream(missionId)

    const result = await call("missions_update", {
      entity: "workstream",
      id,
      fields: { status: "EN_COURS" },
    })

    expect(result.isError).toBeFalsy()
    expect((await prisma.workstream.findUniqueOrThrow({ where: { id } })).status).toBe("EN_COURS")
  })

  it("fills one details section of a workstream and refuses it on a phase", async () => {
    const { missionId, phaseId } = await seedMission()
    const { id } = await createWorkstream(missionId)

    const filled = await call("missions_update", {
      entity: "workstream",
      id,
      detailsSection: { heading: "Contexte", content: "Le moteur actuel est lent." },
    })
    const onPhase = await call("missions_update", {
      entity: "phase",
      id: phaseId,
      detailsSection: { heading: "Contexte", content: "x" },
    })

    expect(filled.isError).toBeFalsy()
    expect((await prisma.workstream.findUniqueOrThrow({ where: { id } })).details).toContain(
      "Le moteur actuel est lent.",
    )
    expect(onPhase.isError).toBe(true)
  })

  it("links then unlinks two workstreams of a mission", async () => {
    const { missionId } = await seedMission()
    const first = await createWorkstream(missionId)
    const second = await createWorkstream(missionId, { title: "Migration" })

    const linked = await call("missions_update", {
      entity: "workstream",
      id: first.id,
      fields: { link: second.id },
    })
    const linkCount = await prisma.workstreamLink.count()
    const unlinked = await call("missions_update", {
      entity: "workstream",
      id: first.id,
      fields: { unlink: second.id },
    })

    expect(linked.isError).toBeFalsy()
    expect(linkCount).toBe(1)
    expect(unlinked.isError).toBeFalsy()
    expect(await prisma.workstreamLink.count()).toBe(0)
  })

  it("refuses a link sent with another field", async () => {
    const { missionId } = await seedMission()
    const first = await createWorkstream(missionId)
    const second = await createWorkstream(missionId, { title: "Migration" })

    const result = await call("missions_update", {
      entity: "workstream",
      id: first.id,
      fields: { link: second.id, title: "Renommé" },
    })

    expect(result.isError).toBe(true)
    expect(await prisma.workstreamLink.count()).toBe(0)
    expect((await prisma.workstream.findUniqueOrThrow({ where: { id: first.id } })).title).toBe(
      "Refonte du moteur de recherche",
    )
  })
})

async function seedWorkstreamOfMission() {
  const mission = await seedMission()
  return { ...mission, workstreamId: await seedWorkstream(mission.missionId) }
}

describe("workstream items", () => {
  it("checks then unchecks a task", async () => {
    const { workstreamId } = await seedWorkstreamOfMission()
    const created = await call("missions_create", {
      entity: "workstream-task",
      data: { workstreamId, label: "Cadrer le périmètre" },
    })
    const { id } = jsonOf(created) as { id: string }

    const checked = await call("missions_update", {
      entity: "workstream-task",
      id,
      fields: { done: true },
    })
    const fetched = await call("missions_fetch", { entity: "workstream", id: workstreamId })
    const { doneOn } = await prisma.workstreamTask.findUniqueOrThrow({ where: { id } })
    await call("missions_update", { entity: "workstream-task", id, fields: { done: false } })

    expect(checked.isError).toBeFalsy()
    expect(doneOn).not.toBeNull()
    expect(jsonOf(fetched)).toMatchObject({ taskProgress: { done: 1, total: 1 } })
    expect((await prisma.workstreamTask.findUniqueOrThrow({ where: { id } })).doneOn).toBeNull()
  })

  it("refuses done sent with another task field", async () => {
    const { workstreamId } = await seedWorkstreamOfMission()
    const taskId = await seedWorkstreamTask(workstreamId, { label: "Cadrer" })

    const result = await call("missions_update", {
      entity: "workstream-task",
      id: taskId,
      fields: { done: true, label: "Autre" },
    })

    expect(result.isError).toBe(true)
    expect(await prisma.workstreamTask.findUniqueOrThrow({ where: { id: taskId } })).toMatchObject({
      label: "Cadrer",
      doneOn: null,
    })
  })

  it("creates an epic, files a task under it and shows both in the workstream", async () => {
    const { workstreamId } = await seedWorkstreamOfMission()
    const epic = await call("missions_create", {
      entity: "workstream-epic",
      data: { workstreamId, name: "Mesure" },
    })
    const { id: epicId } = jsonOf(epic) as { id: string }

    const task = await call("missions_create", {
      entity: "workstream-task",
      data: { workstreamId, label: "Jeu d'évaluation", epicId },
    })
    const fetched = await call("missions_fetch", { entity: "workstream", id: workstreamId })

    expect(task.isError).toBeFalsy()
    expect(jsonOf(fetched)).toMatchObject({
      epics: [{ id: epicId, name: "Mesure", taskProgress: { done: 0, total: 1 } }],
      tasks: [{ label: "Jeu d'évaluation", epicId, epic: "Mesure", doneOn: null }],
    })
  })

  it("names the way out of a taken epic name and of an epic of another workstream", async () => {
    const { missionId, workstreamId } = await seedWorkstreamOfMission()
    const other = await seedWorkstream(missionId, { title: "Migration" })
    const epicId = await seedWorkstreamEpic(other, { name: "Mesure" })

    const taken = await call("missions_create", {
      entity: "workstream-epic",
      data: { workstreamId: other, name: "Mesure" },
    })
    const elsewhere = await call("missions_create", {
      entity: "workstream-task",
      data: { workstreamId, label: "Indexer", epicId },
    })

    expect([taken.isError, elsewhere.isError]).toEqual([true, true])
    expect(textOf(taken)).toContain("missions_fetch")
    expect(textOf(elsewhere)).toContain("workstream-epic")
    expect(await prisma.workstreamTask.count()).toBe(0)
  })

  it("resolves then reopens an open point", async () => {
    const { workstreamId } = await seedWorkstreamOfMission()
    const created = await call("missions_create", {
      entity: "workstream-open-point",
      data: { workstreamId, text: "Accès au dépôt" },
    })
    const { id } = jsonOf(created) as { id: string }

    const resolved = await call("missions_update", {
      entity: "workstream-open-point",
      id,
      fields: { resolved: true, resolution: "Accès donné" },
    })
    const afterResolve = await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })
    const reopened = await call("missions_update", {
      entity: "workstream-open-point",
      id,
      fields: { resolved: false },
    })

    expect(resolved.isError).toBeFalsy()
    expect(afterResolve).toMatchObject({ resolution: "Accès donné" })
    expect(afterResolve.resolvedOn).not.toBeNull()
    expect(reopened.isError).toBeFalsy()
    expect(await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id } })).toMatchObject({
      resolvedOn: null,
      resolution: null,
    })
  })

  it("refuses resolved sent with text", async () => {
    const { workstreamId } = await seedWorkstreamOfMission()
    const point = await prisma.workstreamOpenPoint.create({
      data: { workstreamId, text: "Accès", openedOn: isoDayToDate("2027-01-04") },
    })

    const result = await call("missions_update", {
      entity: "workstream-open-point",
      id: point.id,
      fields: { resolved: true, text: "Autre" },
    })

    expect(result.isError).toBe(true)
    expect(
      await prisma.workstreamOpenPoint.findUniqueOrThrow({ where: { id: point.id } }),
    ).toMatchObject({ text: "Accès", resolvedOn: null })
  })

  it("adds a note dated today by default", async () => {
    const { workstreamId } = await seedWorkstreamOfMission()

    const created = await call("missions_create", {
      entity: "workstream-note",
      data: { workstreamId, text: "Point client" },
    })

    const { id } = jsonOf(created) as { id: string }
    const note = await prisma.workstreamNote.findUniqueOrThrow({ where: { id } })
    expect(note.text).toBe("Point client")
    expect(dateColumnIsoDay(note.date)).toBe(zonedIsoDay(new Date()))
  })

  it("returns the items of a period for a mission and requires the mission", async () => {
    const { missionId, workstreamId } = await seedWorkstreamOfMission()
    await prisma.workstreamNote.create({
      data: { workstreamId, text: "Dans la période", date: isoDayToDate("2027-03-10") },
    })
    await prisma.workstreamNote.create({
      data: { workstreamId, text: "Hors période", date: isoDayToDate("2027-04-10") },
    })
    await seedWorkstreamTask(workstreamId, { label: "Indexer", doneOn: isoDayToDate("2027-03-11") })

    const inPeriod = await call("missions_query", {
      entity: "workstream",
      filters: { missionId, period: { from: "2027-03-01", to: "2027-03-31" } },
    })
    const withoutMission = await call("missions_query", {
      entity: "workstream",
      filters: { period: { from: "2027-03-01", to: "2027-03-31" } },
    })

    expect(jsonOf(inPeriod)).toMatchObject({
      total: 1,
      rows: [
        {
          workstreamId,
          notes: [{ date: "2027-03-10", text: "Dans la période" }],
          tasks: [{ label: "Indexer", epic: null, doneOn: "2027-03-11" }],
        },
      ],
    })
    expect(withoutMission.isError).toBe(true)
  })
})

describe("missions_delete", () => {
  it("does not offer to delete a mission", async () => {
    const { tools } = await client().listTools()

    const { entity } = z
      .object({ properties: z.object({ entity: z.object({ enum: z.array(z.string()) }) }) })
      .parse(tools.find(({ name }) => name === "missions_delete")?.inputSchema).properties

    expect(entity.enum).not.toContain("mission")
    expect(entity.enum).toEqual([
      "phase",
      "activity-report",
      "workstream",
      "workstream-epic",
      "workstream-task",
      "workstream-open-point",
      "workstream-note",
    ])
  })

  it("deletes a task with its exact label and refuses another label", async () => {
    const { workstreamId } = await seedWorkstreamOfMission()
    const taskId = await seedWorkstreamTask(workstreamId, { label: "Cadrer le périmètre" })

    const refused = await call("missions_delete", deleteArgs("workstream-task", taskId, "Cadrer"))
    const countAfterRefusal = await prisma.workstreamTask.count()
    const deleted = await call(
      "missions_delete",
      deleteArgs("workstream-task", taskId, "Cadrer le périmètre"),
    )

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("Cadrer le périmètre")
    expect(countAfterRefusal).toBe(1)
    expect(jsonOf(deleted)).toEqual({
      deleted: { entity: "workstream-task", id: taskId, label: "Cadrer le périmètre" },
      cascade: [],
    })
    expect(await prisma.workstreamTask.count()).toBe(0)
    expect(revalidatePath).toHaveBeenCalledWith("/admin", "layout")
  })

  it("deletes an open point and a note", async () => {
    const { workstreamId } = await seedWorkstreamOfMission()
    const point = await prisma.workstreamOpenPoint.create({
      data: { workstreamId, text: "Accès au dépôt", openedOn: isoDayToDate("2027-01-04") },
    })
    const note = await prisma.workstreamNote.create({
      data: { workstreamId, text: "Point client", date: isoDayToDate("2027-01-05") },
    })

    const deletedPoint = await call(
      "missions_delete",
      deleteArgs("workstream-open-point", point.id, "Accès au dépôt"),
    )
    const deletedNote = await call(
      "missions_delete",
      deleteArgs("workstream-note", note.id, "Point client"),
    )

    expect(deletedPoint.isError).toBeFalsy()
    expect(deletedNote.isError).toBeFalsy()
    expect(await prisma.workstreamOpenPoint.count()).toBe(0)
    expect(await prisma.workstreamNote.count()).toBe(0)
  })

  it("deletes an epic and keeps its tasks", async () => {
    const { workstreamId } = await seedWorkstreamOfMission()
    const epicId = await seedWorkstreamEpic(workstreamId, { name: "Mesure" })
    await seedWorkstreamTask(workstreamId, { epicId, label: "Indexer" })

    const result = await call("missions_delete", deleteArgs("workstream-epic", epicId, "Mesure"))

    expect(result.isError).toBeFalsy()
    expect(await prisma.workstreamEpic.count()).toBe(0)
    expect(await prisma.workstreamTask.findFirstOrThrow()).toMatchObject({ epicId: null })
  })

  it("refuses a phase that has reports", async () => {
    const { missionId, phaseId } = await seedMission()
    await seedActivityReport(missionId, phaseId)

    const result = await call("missions_delete", deleteArgs("phase", phaseId, "BDC T1"))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("missions_update")
    expect(textOf(result)).toContain("missions_delete")
    expect(await prisma.missionPhase.count()).toBe(1)
  })

  it("names the invoices when a phase cannot be deleted", async () => {
    const { missionId, phaseId, globexId } = await seedMission()
    await seedActivityReport(missionId, phaseId)
    await seedInvoice({ opportunityId: missionId, phaseId, contractorId: globexId })

    const result = await call("missions_delete", deleteArgs("phase", phaseId, "BDC T1"))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("invoices")
    expect(textOf(result)).toContain("comptabilite_delete")
    expect(textOf(result)).not.toContain("reports")
    expect(await prisma.missionPhase.count()).toBe(1)
  })

  it("refuses a sent report and deletes an unsent one with its documents", async () => {
    const { missionId, phaseId } = await seedMission()
    const sent = await seedActivityReport(missionId, phaseId, {
      month: isoDayToDate("2027-01-01"),
      sentAt: isoDayToDate("2027-02-02"),
    })
    const unsent = await seedActivityReport(missionId, phaseId, {
      month: isoDayToDate("2027-02-01"),
    })
    await seedActivityReportDocument(unsent, null, {
      fileKey: "freelance/missions/cra/doc.png",
    })

    const refused = await call("missions_delete", deleteArgs("activity-report", sent, "2027-01"))
    const deleted = await call("missions_delete", deleteArgs("activity-report", unsent, "2027-02"))

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("sent")
    expect(await prisma.activityReport.count()).toBe(1)
    expect(jsonOf(deleted)).toMatchObject({
      cascade: [{ entity: "file", ids: ["freelance/missions/cra/doc.png"] }],
    })
    expect(deletedKeys()).toEqual(["freelance/missions/cra/doc.png"])
  })

  it("refuses a workstream that has items and deletes an empty one with its links", async () => {
    const { missionId, workstreamId } = await seedWorkstreamOfMission()
    await seedWorkstreamTask(workstreamId, { label: "Cadrer" })
    const empty = await seedWorkstream(missionId, { title: "Vide" })
    const other = await seedWorkstream(missionId, { title: "Autre" })
    const pair = empty < other ? { aId: empty, bId: other } : { aId: other, bId: empty }
    await prisma.workstreamLink.create({ data: pair })

    const refused = await call(
      "missions_delete",
      deleteArgs("workstream", workstreamId, "Refonte du moteur de recherche"),
    )
    const deleted = await call("missions_delete", deleteArgs("workstream", empty, "Vide"))

    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain("ABANDONNE")
    expect(await prisma.workstream.count()).toBe(2)
    expect(jsonOf(deleted)).toMatchObject({
      cascade: [{ entity: "workstream-link", ids: [other] }],
    })
    expect(await prisma.workstreamLink.count()).toBe(0)
  })
})

describe("tools list", () => {
  it("names every entity and announces the delete and upload tools in the server instructions", () => {
    const instructions = client().getInstructions() ?? ""

    expect(MISSIONS_ENTITY_NAMES.filter((entity) => !instructions.includes(entity))).toEqual([])
    expect(instructions).toContain("missions_delete")
    expect(instructions).toContain("missions_upload")
  })

  it("matches the tools list snapshot", async () => {
    const { tools } = await client().listTools()

    const contract = tools.map(({ name, title, description, inputSchema, annotations }) => ({
      name,
      title,
      description,
      inputSchema,
      annotations,
    }))
    await expect(JSON.stringify(contract, null, 2) + "\n").toMatchFileSnapshot(
      "./tools-list.snapshot.json",
    )
  })
})
