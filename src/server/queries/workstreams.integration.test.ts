import { beforeEach, describe, expect, it } from "vitest"

import type { Prisma } from "@/generated/prisma/client"
import { isoDayToDate } from "@/lib/date-time"
import { workstreamDeliverableIdSchema, type WorkstreamId } from "@/lib/ids"
import { recordVersion } from "@/lib/record-version"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedCompany,
  seedWorkstream,
  seedWorkstreamDeliverable,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import {
  findDeliverableFileForAdmin,
  findMissionWorkstreamDetailsForAdmin,
  findMissionWorkstreamsForAdmin,
  findWorkstreamForAdmin,
  findWorkstreamItemForAdmin,
  findWorkstreamItemsForAdmin,
  findWorkstreamItemsInPeriod,
} from "./workstreams"

const day = isoDayToDate

function only<T>(items: readonly T[]): T {
  const [item] = items
  if (item === undefined) throw new Error("Expected one item, got none")
  return item
}

const seedTask = (
  workstreamId: WorkstreamId,
  label: string,
  data: Partial<Prisma.WorkstreamTaskUncheckedCreateInput> = {},
) => prisma.workstreamTask.create({ data: { workstreamId, label, ...data } })

const seedDeliverable = (
  workstreamId: WorkstreamId,
  label: string,
  data: Partial<Prisma.WorkstreamDeliverableUncheckedCreateInput> = {},
) => seedWorkstreamDeliverable(workstreamId, { label, ...data })

const seedPoint = (
  workstreamId: WorkstreamId,
  text: string,
  data: Partial<Prisma.WorkstreamOpenPointUncheckedCreateInput> = {},
) =>
  prisma.workstreamOpenPoint.create({
    data: { workstreamId, text, openedOn: day("2027-01-04"), ...data },
  })

const seedNote = (workstreamId: WorkstreamId, text: string, date: string) =>
  prisma.workstreamNote.create({ data: { workstreamId, text, date: day(date) } })

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("findMissionWorkstreamsForAdmin", () => {
  it("lists the workstreams of a mission by priority then take date, with their counters", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const low = await seedWorkstream(opportunityId, { title: "Support", priority: "BASSE" })
    const later = await seedWorkstream(opportunityId, {
      title: "Migration",
      takenOn: day("2027-02-01"),
    })
    const earlier = await seedWorkstream(opportunityId, {
      title: "Recherche",
      takenOn: day("2027-01-04"),
      estimatedDays: 4.5,
      status: "EN_COURS",
    })
    await seedWorkstream(await seedAcceptedOpportunity(), { title: "Audit Globex" })
    await seedTask(earlier, "Cadrer", { doneOn: day("2027-01-05") })
    await seedTask(earlier, "Indexer")
    await seedPoint(earlier, "Quel volume ?")
    await seedPoint(earlier, "Quel SLA ?", { resolvedOn: day("2027-01-06"), resolution: "99,9 %" })

    const rows = await findMissionWorkstreamsForAdmin(opportunityId)

    expect(rows.map((row) => row.id)).toEqual([earlier, later, low])
    expect(rows[0]).toEqual({
      id: earlier,
      title: "Recherche",
      status: "EN_COURS",
      priority: "HAUTE",
      types: ["ARCHITECTURE"],
      estimatedDays: 4.5,
      takenOn: day("2027-01-04"),
      taskProgress: { done: 1, total: 2 },
      openPointsCount: 1,
    })
    expect(rows[1]).toMatchObject({ taskProgress: { done: 0, total: 0 }, openPointsCount: 0 })
  })
})

describe("findMissionWorkstreamDetailsForAdmin", () => {
  it("returns the detail of every workstream of the mission and none of another mission", async () => {
    const { id: clientId } = await seedCompany()
    const opportunityId = await seedAcceptedOpportunity({ clientId })
    const otherOpportunityId = await seedAcceptedOpportunity({ clientId })
    const id = await seedWorkstream(opportunityId, { title: "Recherche" })
    await seedWorkstream(otherOpportunityId, { title: "Migration" })
    await seedTask(id, "Cadrer", { doneOn: day("2027-01-05") })
    await seedTask(id, "Indexer", { group: "Lot 1" })
    await seedPoint(id, "Quel volume ?")

    const details = await findMissionWorkstreamDetailsForAdmin(opportunityId)

    expect(details).toHaveLength(1)
    expect(details[0]).toMatchObject({
      id,
      opportunityId,
      title: "Recherche",
      taskProgress: { done: 1, total: 2 },
      openPointsCount: 1,
    })
    expect(
      details[0]?.taskGroups.map((group) => [group.group, group.items.map((t) => t.label)]),
    ).toEqual([
      [null, ["Cadrer"]],
      ["Lot 1", ["Indexer"]],
    ])
  })
})

describe("findWorkstreamForAdmin", () => {
  it("returns null for an unknown id", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    await prisma.workstream.delete({ where: { id } })

    expect(await findWorkstreamForAdmin(id)).toBeNull()
  })

  it("groups tasks and deliverables, ungrouped first, and lists the groups in use", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const id = await seedWorkstream(opportunityId, { details: "# Contexte" })
    await seedTask(id, "Lot 2 : tests", { group: "Lot 2" })
    await seedTask(id, "Sans lot")
    await seedTask(id, "Lot 1 : API", {
      group: "Lot 1",
      ticketRef: "ACME-12",
      ticketUrl: "https://example.com/ACME-12",
      doneOn: day("2027-01-06"),
    })
    await seedTask(id, "Lot 2 : docs", { group: "Lot 2" })
    await seedDeliverable(id, "Note de cadrage", { reference: "DOC-1" })
    await seedDeliverable(id, "Maquette", {
      group: "Lot 3",
      status: "EN_COURS",
      url: "https://example.com/maquette",
    })

    const detail = await findWorkstreamForAdmin(id)

    expect(
      detail?.taskGroups.map((group) => [group.group, group.items.map((t) => t.label)]),
    ).toEqual([
      [null, ["Sans lot"]],
      ["Lot 2", ["Lot 2 : tests", "Lot 2 : docs"]],
      ["Lot 1", ["Lot 1 : API"]],
    ])
    expect(detail?.taskGroups[2]?.items[0]).toMatchObject({
      group: "Lot 1",
      ticketRef: "ACME-12",
      ticketUrl: "https://example.com/ACME-12",
      doneOn: day("2027-01-06"),
    })
    expect(detail?.deliverableGroups.map((group) => group.group)).toEqual([null, "Lot 3"])
    expect(detail?.deliverableGroups[1]?.items[0]).toMatchObject({
      label: "Maquette",
      status: "EN_COURS",
      url: "https://example.com/maquette",
      fileName: null,
      size: null,
    })
    expect(detail?.groups).toEqual(["Lot 2", "Lot 1", "Lot 3"])
    expect(detail).toMatchObject({
      opportunityId,
      details: "# Contexte",
      taskProgress: { done: 1, total: 4 },
    })
  })

  it("exposes the version the update checks against", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    const { updatedAt } = await prisma.workstream.findUniqueOrThrow({ where: { id } })

    const detail = await findWorkstreamForAdmin(id)

    expect(detail?.version).toBe(recordVersion([updatedAt]))
  })

  it("splits open and resolved points and orders notes from the latest", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    await seedPoint(id, "Premier créé", { openedOn: day("2027-01-10") })
    await seedPoint(id, "Second créé", { openedOn: day("2027-01-05") })
    await seedPoint(id, "Résolu tôt", {
      resolvedOn: day("2027-01-08"),
      resolution: "Fait",
    })
    await seedPoint(id, "Résolu tard", { resolvedOn: day("2027-01-20"), resolution: "Ok" })
    await seedNote(id, "Ancienne", "2027-01-05")
    await seedNote(id, "Récente", "2027-01-15")

    const detail = await findWorkstreamForAdmin(id)

    expect(detail?.openPoints.map((point) => point.text)).toEqual(["Premier créé", "Second créé"])
    expect(detail?.openPointsCount).toBe(2)
    expect(detail?.resolvedPoints.map((point) => point.text)).toEqual(["Résolu tard", "Résolu tôt"])
    expect(detail?.resolvedPoints[0]).toMatchObject({
      resolvedOn: day("2027-01-20"),
      resolution: "Ok",
    })
    expect(detail?.notes.map((note) => note.text)).toEqual(["Récente", "Ancienne"])
  })

  it("lists linked workstreams whichever side the read workstream is on", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const titles = new Map<WorkstreamId, string>()
    for (const title of ["Un", "Deux", "Trois"]) {
      titles.set(await seedWorkstream(opportunityId, { title }), title)
    }
    // Ordre des identifiants choisi explicitement : `middle` est `bId` du premier lien, `aId` du second.
    const [lowest, middle, highest] = [...titles.keys()].toSorted()
    if (lowest === undefined || middle === undefined || highest === undefined) {
      throw new Error("Expected three workstreams")
    }
    await prisma.workstreamLink.create({ data: { aId: lowest, bId: middle } })
    await prisma.workstreamLink.create({ data: { aId: middle, bId: highest } })
    await prisma.workstream.update({ where: { id: lowest }, data: { status: "FAIT" } })
    await prisma.workstream.update({ where: { id: highest }, data: { status: "EN_PAUSE" } })

    const detail = await findWorkstreamForAdmin(middle)

    expect(detail?.links).toEqual([
      { id: lowest, title: titles.get(lowest), status: "FAIT" },
      { id: highest, title: titles.get(highest), status: "EN_PAUSE" },
    ])
  })
})

describe("findDeliverableFileForAdmin", () => {
  it("returns the key and name of a deliverable with a file", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    const deliverableId = await seedDeliverable(id, "Rapport", {
      fileKey: "missions/workstreams/rapport.pdf",
      fileName: "rapport.pdf",
      size: 1024,
    })

    const file = await findDeliverableFileForAdmin(deliverableId)

    expect(file).toEqual({
      fileKey: "missions/workstreams/rapport.pdf",
      fileName: "rapport.pdf",
    })
  })

  it("returns null for a deliverable without a file", async () => {
    const id = await seedWorkstream(await seedAcceptedOpportunity())
    const deliverableId = await seedDeliverable(id, "Lien", { url: "https://example.com/doc" })

    const file = await findDeliverableFileForAdmin(deliverableId)

    expect(file).toBeNull()
  })

  it("returns null for an unknown id", async () => {
    const file = await findDeliverableFileForAdmin(workstreamDeliverableIdSchema.parse("unknown"))

    expect(file).toBeNull()
  })
})

describe("findWorkstreamItemsInPeriod", () => {
  const period = { startDate: day("2027-02-01"), endDate: day("2027-02-28") }

  it("gathers notes, advanced deliverables and open points of the period per workstream", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const active = await seedWorkstream(opportunityId, { title: "Recherche" })
    await seedNote(active, "Avant", "2027-01-31")
    await seedNote(active, "Premier jour", "2027-02-01")
    await seedNote(active, "Dernier jour", "2027-02-28")
    await seedNote(active, "Après", "2027-03-01")
    await seedDeliverable(active, "Livré", { status: "FAIT", statusChangedOn: day("2027-02-10") })
    await seedDeliverable(active, "Démarré", {
      status: "EN_COURS",
      statusChangedOn: day("2027-02-28"),
    })
    await seedDeliverable(active, "En pause", {
      status: "EN_PAUSE",
      statusChangedOn: day("2027-02-10"),
    })
    await seedDeliverable(active, "Livré avant", {
      status: "FAIT",
      statusChangedOn: day("2027-01-31"),
    })
    await seedPoint(active, "Ouvert avant, résolu pendant", {
      openedOn: day("2027-01-20"),
      resolvedOn: day("2027-02-05"),
      resolution: "Réglé",
    })
    await seedPoint(active, "Ouvert pendant", { openedOn: day("2027-02-28") })
    await seedPoint(active, "Résolu avant", {
      openedOn: day("2027-01-10"),
      resolvedOn: day("2027-01-31"),
      resolution: "Réglé",
    })
    await seedPoint(active, "Ouvert après", { openedOn: day("2027-03-01") })
    await seedWorkstream(opportunityId, { title: "Silencieux" })
    const other = await seedWorkstream(await seedAcceptedOpportunity(), { title: "Audit Globex" })
    await seedNote(other, "Ailleurs", "2027-02-10")

    const items = await findWorkstreamItemsInPeriod(opportunityId, period)

    expect(items).toHaveLength(1)
    const [item] = items
    expect(item).toMatchObject({ workstreamId: active, title: "Recherche" })
    expect(item?.notes.map((note) => note.text)).toEqual(["Premier jour", "Dernier jour"])
    expect(item?.deliverables).toEqual([
      { label: "Livré", status: "FAIT", statusChangedOn: day("2027-02-10") },
      { label: "Démarré", status: "EN_COURS", statusChangedOn: day("2027-02-28") },
    ])
    expect(item?.openPoints).toEqual([
      {
        text: "Ouvert avant, résolu pendant",
        openedOn: day("2027-01-20"),
        resolvedOn: day("2027-02-05"),
      },
      { text: "Ouvert pendant", openedOn: day("2027-02-28"), resolvedOn: null },
    ])
  })

  it("keeps a point still open after the period", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const id = await seedWorkstream(opportunityId)
    await seedPoint(id, "Traîne", { openedOn: day("2027-01-05") })

    const items = await findWorkstreamItemsInPeriod(opportunityId, period)

    expect(only(items).openPoints).toEqual([
      { text: "Traîne", openedOn: day("2027-01-05"), resolvedOn: null },
    ])
  })

  it("keeps a point resolved on the first day of the period", async () => {
    const opportunityId = await seedAcceptedOpportunity()
    const id = await seedWorkstream(opportunityId)
    await seedPoint(id, "Résolu le premier", {
      openedOn: day("2027-01-05"),
      resolvedOn: day("2027-02-01"),
      resolution: "Ok",
    })

    const items = await findWorkstreamItemsInPeriod(opportunityId, period)

    expect(only(items).openPoints).toHaveLength(1)
  })
})

describe("findWorkstreamItemForAdmin", () => {
  it("reads an item with its workstream id", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
    const task = await seedTask(workstreamId, "Cadrer le périmètre")
    const note = await seedNote(workstreamId, "Point client", "2027-01-15")

    const readTask = await findWorkstreamItemForAdmin("workstream-task", task.id)
    const readNote = await findWorkstreamItemForAdmin("workstream-note", note.id)

    expect(readTask).toMatchObject({ id: task.id, label: "Cadrer le périmètre", workstreamId })
    expect(readNote).toMatchObject({ id: note.id, text: "Point client", workstreamId })
  })

  it("returns null for an unknown item", async () => {
    const item = await findWorkstreamItemForAdmin("workstream-deliverable", "missing")

    expect(item).toBeNull()
  })
})

describe("findWorkstreamItemsForAdmin", () => {
  it("lists the items of a workstream in display order", async () => {
    const workstreamId = await seedWorkstream(await seedAcceptedOpportunity())
    await seedTask(workstreamId, "Première")
    await seedTask(workstreamId, "Seconde")
    await seedNote(workstreamId, "Ancienne", "2027-01-05")
    await seedNote(workstreamId, "Récente", "2027-01-15")

    const tasks = await findWorkstreamItemsForAdmin("workstream-task", workstreamId)
    const notes = await findWorkstreamItemsForAdmin("workstream-note", workstreamId)

    expect(tasks.map((task) => task.label)).toEqual(["Première", "Seconde"])
    expect(notes.map((note) => note.text)).toEqual(["Récente", "Ancienne"])
  })
})
