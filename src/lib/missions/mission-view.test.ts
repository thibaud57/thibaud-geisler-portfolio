import type { Route } from "next"
import { describe, expect, it } from "vitest"

import type { ContractDocumentKind } from "@/generated/prisma/client"
import { isoDayToDate } from "@/lib/date-time"
import { companyIdSchema, opportunityIdSchema, type OpportunityId } from "@/lib/ids"

import {
  contractDocumentLabel,
  contractFactLabel,
  defaultMissionOf,
  displayedDailyRate,
  missionHeaderProps,
  missionStartOf,
  phaseOfDay,
  selectMission,
  sortMissionDocuments,
  viaLabel,
  type HeaderMission,
} from "./mission-view"
import type { PhasePeriod } from "./phases"

const TODAY = isoDayToDate("2027-02-10")

function period(startDate: string, endDate: string): PhasePeriod {
  return { startDate: isoDayToDate(startDate), endDate: isoDayToDate(endDate) }
}

function labelled(
  label: string,
  startDate: string,
  endDate: string,
): PhasePeriod & { label: string } {
  return { ...period(startDate, endDate), label }
}

const ACME = { name: "Acme" }
const GLOBEX = { name: "Globex" }

function mission(id: string, overrides: Partial<HeaderMission> = {}): HeaderMission {
  return {
    id: opportunityIdSchema.parse(id),
    title: `Mission ${id}`,
    ongoing: false,
    startMonth: null,
    client: ACME,
    intermediary: null,
    phases: [],
    ...overrides,
  }
}

function documentOf(
  overrides: Partial<{
    companyId: string
    kind: ContractDocumentKind
    reference: string | null
    signedAt: Date | null
    createdAt: Date
  }> = {},
) {
  return {
    companyId: "globex",
    kind: "BON_DE_COMMANDE" as const,
    reference: null,
    signedAt: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  }
}

const FINISHED_2025 = mission("finished-2025", {
  phases: [labelled("BDC 2025", "2025-03-03", "2025-09-30")],
})
const ONGOING_JAN = mission("ongoing-jan", {
  ongoing: true,
  phases: [labelled("BDC T1", "2027-01-04", "2027-06-30")],
})
const ONGOING_FEB = mission("ongoing-feb", {
  ongoing: true,
  phases: [labelled("BDC T2", "2027-02-01", "2027-06-30")],
})

describe("defaultMissionOf", () => {
  it("picks the ongoing mission", () => {
    const missions = [FINISHED_2025, ONGOING_JAN] as const

    expect(defaultMissionOf(missions)).toBe(ONGOING_JAN)
  })

  it("picks the latest started of two ongoing missions", () => {
    const missions = [ONGOING_JAN, ONGOING_FEB] as const

    expect(defaultMissionOf(missions)).toBe(ONGOING_FEB)
  })

  it("picks the most recent mission when none is ongoing", () => {
    const older = mission("older", { phases: [labelled("A", "2024-01-08", "2024-06-28")] })
    const missions = [older, FINISHED_2025] as const

    expect(defaultMissionOf(missions)).toBe(FINISHED_2025)
  })
})

describe("missionStartOf", () => {
  it("starts a mission without phase at its start month", () => {
    const startMonth = isoDayToDate("2027-01-01")

    expect(missionStartOf({ phases: [], startMonth })).toEqual(startMonth)
  })
})

describe("selectMission", () => {
  it("rejects a mission parameter that belongs to no mission", () => {
    const missions = [FINISHED_2025, ONGOING_JAN] as const

    expect(selectMission(missions, "0193c0de-0000-7000-8000-0000000000ff")).toBeNull()
    expect(selectMission(missions, undefined)).toBe(ONGOING_JAN)
    expect(selectMission(missions, FINISHED_2025.id)).toBe(FINISHED_2025)
  })
})

describe("phaseOfDay", () => {
  it("includes both bounds of the period", () => {
    const phase = period("2027-01-04", "2027-03-31")

    expect(phaseOfDay([phase], isoDayToDate("2027-01-04"))).toBe(phase)
    expect(phaseOfDay([phase], isoDayToDate("2027-03-31"))).toBe(phase)
    expect(phaseOfDay([phase], isoDayToDate("2027-04-01"))).toBeNull()
  })
})

describe("displayedDailyRate", () => {
  const phases = [
    { ...period("2027-01-04", "2027-03-31"), dailyRate: 600 },
    { ...period("2027-04-01", "2027-06-30"), dailyRate: 620 },
  ]

  it("shows the daily rate of the phase of the day, else of the last phase, else of the opportunity", () => {
    expect(displayedDailyRate(phases, 550, isoDayToDate("2027-02-10"))).toBe(600)
    expect(displayedDailyRate(phases, 550, isoDayToDate("2027-07-15"))).toBe(620)
    expect(displayedDailyRate([], 550, TODAY)).toBe(550)
    expect(displayedDailyRate([], null, TODAY)).toBeNull()
  })
})

describe("contractDocumentLabel", () => {
  it("labels a document with its reference", () => {
    const withReference = contractDocumentLabel({ kind: "BON_DE_COMMANDE", reference: "BC-0001" })
    const withoutReference = contractDocumentLabel({ kind: "CONTRAT_CADRE", reference: null })

    expect(withReference).toBe("Bon de commande BC-0001")
    expect(withoutReference).toBe("Contrat-cadre")
  })
})

describe("contractFactLabel", () => {
  it("puts the latest signed framework contract before the phase document", () => {
    const documents = [
      documentOf({
        kind: "CONTRAT_CADRE",
        reference: "CC-2025",
        signedAt: new Date("2025-12-01T00:00:00Z"),
      }),
      documentOf({
        kind: "CONTRAT_CADRE",
        reference: "CC-2026",
        signedAt: new Date("2026-12-15T00:00:00Z"),
      }),
      documentOf({ kind: "CONTRAT_CADRE", reference: "CC-2027" }),
      documentOf({
        companyId: "initech",
        kind: "CONTRAT_CADRE",
        reference: "CC-INITECH",
        signedAt: new Date("2026-12-20T00:00:00Z"),
      }),
    ]
    const phase = {
      contractor: { id: "globex" },
      document: { kind: "BON_DE_COMMANDE" as const, reference: "BC-0001" },
    }

    expect(contractFactLabel(phase, documents)).toBe(
      "Contrat-cadre CC-2026 · Bon de commande BC-0001",
    )
  })

  it("names the framework contract once when it is the phase document", () => {
    const documents = [
      documentOf({
        kind: "CONTRAT_CADRE",
        reference: "CC-1",
        signedAt: new Date("2026-12-15T00:00:00Z"),
      }),
    ]
    const phase = {
      contractor: { id: "globex" },
      document: { kind: "CONTRAT_CADRE" as const, reference: "CC-1" },
    }

    expect(contractFactLabel(phase, documents)).toBe("Contrat-cadre CC-1")
  })

  it("falls back on what exists and on nothing without a phase", () => {
    const phase = { contractor: { id: "globex" }, document: null }

    expect(contractFactLabel(phase, [])).toBeNull()
    expect(contractFactLabel(null, [])).toBeNull()
  })
})

describe("viaLabel", () => {
  it("shows a via label only with both a client and an intermediary", () => {
    expect(viaLabel({ client: ACME, intermediary: GLOBEX })).toBe("via Globex")
    expect(viaLabel({ client: ACME, intermediary: null })).toBeNull()
    expect(viaLabel({ client: null, intermediary: GLOBEX })).toBeNull()
  })
})

describe("sortMissionDocuments", () => {
  it("orders documents by kind then most recent first", () => {
    const oldOrder = documentOf({
      reference: "BC-OLD",
      createdAt: new Date("2026-01-01T00:00:00Z"),
    })
    const signedOrder = documentOf({
      reference: "BC-SIGNED",
      signedAt: new Date("2026-06-01T00:00:00Z"),
    })
    const framework = documentOf({ kind: "CONTRAT_CADRE", reference: "CC-1" })
    const amendment = documentOf({ kind: "AVENANT", reference: "AV-1" })

    const sorted = sortMissionDocuments([oldOrder, amendment, signedOrder, framework])

    expect(sorted.map((document) => document.reference)).toEqual([
      "CC-1",
      "BC-SIGNED",
      "BC-OLD",
      "AV-1",
    ])
  })
})

describe("missionHeaderProps", () => {
  const client = { id: companyIdSchema.parse("acme"), name: "Acme", logoFilename: null }
  const hrefOf = (id: OpportunityId) => `/admin/missions/acme?mission=${id}` as Route

  it("builds one option per mission with the href given by the page", () => {
    const withoutPhase = mission("no-phase")

    const props = missionHeaderProps(
      { client, missions: [FINISHED_2025, ONGOING_JAN, withoutPhase], mission: ONGOING_JAN },
      hrefOf,
      TODAY,
    )

    expect(props.selectedId).toBe(ONGOING_JAN.id)
    expect(props.selectedTitle).toBe(ONGOING_JAN.title)
    expect(props.missions).toEqual([
      {
        id: FINISHED_2025.id,
        title: FINISHED_2025.title,
        meta: "2025",
        href: hrefOf(FINISHED_2025.id),
      },
      {
        id: ONGOING_JAN.id,
        title: ONGOING_JAN.title,
        meta: "en cours",
        href: hrefOf(ONGOING_JAN.id),
      },
      {
        id: withoutPhase.id,
        title: withoutPhase.title,
        meta: "sans phase",
        href: hrefOf(withoutPhase.id),
      },
    ])
  })

  it("shows the day phase and the via badge in the header", () => {
    const viaGlobex = { ...ONGOING_JAN, intermediary: GLOBEX }

    const via = missionHeaderProps(
      { client, missions: [viaGlobex], mission: viaGlobex },
      hrefOf,
      TODAY,
    )
    const direct = missionHeaderProps(
      { client, missions: [ONGOING_JAN], mission: ONGOING_JAN },
      hrefOf,
      TODAY,
    )

    expect(via).toMatchObject({ dayPhaseLabel: "BDC T1", ongoing: true, via: "via Globex" })
    expect(direct.via).toBeNull()
  })
})
