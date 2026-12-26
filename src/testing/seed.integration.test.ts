import { beforeAll, beforeEach, describe, expect, it } from "vitest"

import { Prisma } from "@/generated/prisma/client"
import { todayActionsOf } from "@/lib/crm/home"
import { toMonthValue } from "@/lib/crm/opportunities"
import { isFridayIso } from "@/lib/crm/weekly-reviews"
import { declarationRowStatus } from "@/lib/comptabilite/declarations"
import { checkInvoiceNumber } from "@/lib/comptabilite/invoices"
import { DAY_MS, dateColumnIsoDay, zonedIsoDay, zonedToday } from "@/lib/date-time"
import { isActiveRun } from "@/lib/dev/card-runs"
import { monthBounds, periodsOverlap } from "@/lib/missions/phases"
import { UNSETTLED_DEV_AUDIT } from "@/server/dev/audits"
import { UNSETTLED_DEV_RUN } from "@/server/dev/run-state"
import {
  findInvoicesForAdmin,
  findUrssafDeclarationsForAdmin,
  findVatDeclarationsForAdmin,
} from "@/server/queries/comptabilite"
import { findHomeMissionsForAdmin } from "@/server/queries/missions"
import { findAllProspectingActionsForAdmin } from "@/server/queries/prospecting-actions"
import { createProject, prisma, resetDatabase, seedCompany } from "@/testing/prisma"

import { id } from "../../prisma/seed/ids"
import { seedDevData } from "../../prisma/seed/index"

// Un modèle sans donnée de seed s'écrit ici avec sa raison, tout autre reçoit ses lignes
const SEED_EXEMPT_MODELS: Readonly<Partial<Record<Prisma.ModelName, string>>> = {
  Session: "une session naît d'une connexion, `just dev-login` en ouvre une",
  Account: "le compte du fournisseur naît de la connexion Google",
  Verification: "jeton éphémère du parcours de connexion",
  Apikey: "le secret d'une clé n'existe qu'à sa création depuis l'écran",
  McpUploadTicket: "jeton de dépôt éphémère, créé par un outil MCP",
  LoanDocument: "n'existe qu'avec son fichier, le seed n'écrit rien dans le stockage",
  ActivityReportDocument: "n'existe qu'avec son fichier, le seed n'écrit rien dans le stockage",
}

// Le dernier jour d'une année, le premier d'un trimestre, un samedi 2 janvier, un 29 février et un premier
// du mois tombé un dimanche
const PLAYED_DAYS = ["2026-12-31", "2027-01-01", "2027-01-02", "2028-02-29", "2026-11-01"] as const

const seed = (now: Date = new Date()) =>
  seedDevData(prisma, { adminEmail: "jane.doe@example.com", now })

async function countsByModel(): Promise<Record<string, number>> {
  const delegates = prisma as unknown as Record<string, { count: () => Promise<number> }>
  const entries = await Promise.all(
    Object.values(Prisma.ModelName).map(async (model) => {
      const delegate = delegates[model.charAt(0).toLowerCase() + model.slice(1)]
      if (!delegate) throw new Error(`Aucun accès Prisma pour le modèle ${model}`)
      return [model, await delegate.count()] as const
    }),
  )
  return Object.fromEntries(entries)
}

const dayAfter = (day: Date) => new Date(day.getTime() + DAY_MS)

describe("seedDevData on an empty database", () => {
  const now = new Date()

  beforeAll(async () => {
    await resetDatabase()
    await seed(now)
  })

  it("gives data to every model of the schema, or says why not", async () => {
    const counts = await countsByModel()

    const empty = Object.values(Prisma.ModelName).filter((model) => counts[model] === 0)
    // Dans les deux sens : une exemption qui reçoit des lignes est périmée
    expect(empty.toSorted()).toEqual(Object.keys(SEED_EXEMPT_MODELS).toSorted())
  })

  it("has a mission in progress and no active run", async () => {
    const select = { status: true } as const

    const missions = await findHomeMissionsForAdmin(now)
    const runs = [
      ...(await prisma.devCardRun.findMany({ select })),
      ...(await prisma.devAudit.findMany({ select })),
      ...(await prisma.devSpecSession.findMany({ select })),
    ]

    expect(missions.some((mission) => mission.ongoing)).toBe(true)
    expect(runs.filter(isActiveRun)).toEqual([])
    expect(await prisma.crmJobRun.count({ where: { finalStatus: null } })).toBe(0)
    expect(await prisma.assistantTurn.count({ where: { outcome: null } })).toBe(0)
  })

  it("leaves no run of dev to read again, agent-os knowing none of them", async () => {
    const toRead = [
      await prisma.devCardRun.count({ where: UNSETTLED_DEV_RUN }),
      await prisma.devSpecSession.count({ where: UNSETTLED_DEV_RUN }),
      await prisma.devAudit.count({ where: UNSETTLED_DEV_AUDIT }),
    ]

    expect(toRead).toEqual([0, 0, 0])
  })

  it("adds nothing the second time", async () => {
    const first = await countsByModel()

    const outcome = await seed(now)

    expect(outcome).toBe("already_seeded")
    expect(await countsByModel()).toEqual(first)
  })
})

describe("seedDevData on a database it cannot fill", () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it.each([
    { rows: "projects", create: () => createProject() },
    { rows: "companies", create: () => seedCompany() },
  ])("refuses a database that already holds other $rows", async ({ create }) => {
    await create()

    const outcome = seed()

    await expect(outcome).rejects.toThrow("Base non vide")
    expect(await prisma.tag.count()).toBe(0)
  })

  it("keeps nothing when a late insert fails", async () => {
    // L'identifiant du premier job du CRM que le seed écrit, en toute fin de passage
    await prisma.crmJobRun.create({
      data: { id: id(3001), runId: "deja-la", job: "SOURCE_LEADS" },
    })

    const outcome = seed()

    await expect(outcome).rejects.toThrow()
    expect(await prisma.tag.count()).toBe(0)
  })
})

describe.each(PLAYED_DAYS)("seedDevData played on %s", (day) => {
  const now = new Date(`${day}T10:00:00Z`)
  const today = zonedToday(now)

  beforeAll(async () => {
    await resetDatabase()
    await seed(now)
  })

  it("sends the activity report of the previous month", async () => {
    const previousMonth = toMonthValue(new Date(monthBounds(today).startDate.getTime() - DAY_MS))

    const missions = await findHomeMissionsForAdmin(now)

    const report = missions
      .find((mission) => mission.ongoing)
      ?.reports.find(({ month }) => toMonthValue(month) === previousMonth)
    expect(report?.sentAt).toBeInstanceOf(Date)
  })

  it("closes its weekly reviews on past Fridays", async () => {
    const reviews = await prisma.weeklyReview.findMany()

    expect(reviews).not.toHaveLength(0)
    for (const { closingFriday } of reviews) {
      expect(isFridayIso(dateColumnIsoDay(closingFriday))).toBe(true)
      expect(closingFriday.getTime()).toBeLessThan(today.getTime())
    }
  })

  it("leaves an action to do on the day", async () => {
    const actions = todayActionsOf(await findAllProspectingActionsForAdmin(), now)

    expect(actions.map((action) => zonedIsoDay(action.occurredAt))).toContain(zonedIsoDay(now))
  })

  it("keeps every activity report within its phase", async () => {
    const reports = await prisma.activityReport.findMany({ include: { phase: true } })

    expect(reports).not.toHaveLength(0)
    for (const { month, sentAt, phase } of reports) {
      expect(periodsOverlap(monthBounds(month), phase)).toBe(true)
      expect(sentAt === null || sentAt <= today).toBe(true)
    }
  })

  it("chains the phases of a mission without a gap", async () => {
    const phases = await prisma.missionPhase.findMany({ orderBy: { startDate: "asc" } })

    for (const mission of Map.groupBy(phases, (phase) => phase.opportunityId).values()) {
      expect(mission.slice(1).map((phase) => phase.startDate)).toEqual(
        mission.slice(0, -1).map((phase) => dayAfter(phase.endDate)),
      )
    }
  })

  it("starts a conversation with its first turn", async () => {
    const conversations = await prisma.assistantConversation.findMany({ include: { turns: true } })

    expect(conversations).not.toHaveLength(0)
    for (const { createdAt, turns } of conversations) {
      const firstTurnAt = Math.min(...turns.map((turn) => turn.createdAt.getTime()))
      expect(createdAt.getTime()).toBe(firstTurnAt)
    }
  })

  it("has one invoice awaiting its payment and none late", async () => {
    const { invoices, missingRanks } = await findInvoicesForAdmin(now)

    expect(missingRanks).toEqual([])
    expect(invoices.filter((invoice) => invoice.status === "EN_RETARD")).toEqual([])
    expect(invoices.filter((invoice) => invoice.status === "EN_ATTENTE")).toHaveLength(1)
    for (const invoice of invoices) {
      expect(checkInvoiceNumber(invoice.number, invoice.issuedOn).ok).toBe(true)
      expect(invoice.issuedOn <= today).toBe(true)
      expect(invoice.paidOn === null || invoice.paidOn <= today).toBe(true)
    }
  })

  it("declares to URSSAF what the app computes, without a late month", async () => {
    const periods = await findUrssafDeclarationsForAdmin(now)

    expect(periods.filter((period) => period.drift !== null)).toEqual([])
    expect(periods.filter((period) => declarationRowStatus(period, today) === "EN_RETARD")).toEqual(
      [],
    )
    const declared = periods.flatMap(({ record }) => (record === null ? [] : [record]))
    expect(declared).not.toHaveLength(0)
    expect(declared.every(({ declaredOn }) => declaredOn !== null && declaredOn <= today)).toBe(
      true,
    )
  })

  it("declares the VAT the app computes and leaves a finished return to declare", async () => {
    const { periods } = await findVatDeclarationsForAdmin(now)

    expect(periods.filter((period) => period.drift !== null)).toEqual([])
    expect(periods.some((period) => period.status === "PRELEVEE")).toBe(true)
    // La recette /verify y joue ses achats
    expect(periods.some((period) => period.record === null)).toBe(true)
  })
})
