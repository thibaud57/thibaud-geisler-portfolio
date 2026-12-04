import type { SourcingCandidate } from "@/generated/prisma/client"
import type { LastRun } from "@/lib/agent-jobs/jobs"
import type { SourcingViewCandidate } from "@/lib/agent-jobs/sourcing-view"

import { RUN_ID } from "./agent-os-fixtures"

export function sourcingViewCandidate(
  overrides: Partial<SourcingViewCandidate> = {},
): SourcingViewCandidate {
  return {
    id: "cd-1",
    status: "A_TRIER",
    companyName: "Acme",
    title: "Mission freelance : agents IA",
    family: "OFFRE_MISSION",
    relevance: "HAUTE",
    freshness: "RECENT",
    zone: "PARIS",
    contactName: "Jane Doe",
    contactJobTitle: "CTO",
    matchReason: "Besoin d'agents IA en production",
    sourceUrl: "https://example.com/offres/agents-ia",
    createdAt: new Date("2026-11-20T10:00:00Z"),
    ...overrides,
  }
}

export function lastRun(overrides: Partial<LastRun> = {}): LastRun {
  return {
    runId: RUN_ID,
    status: "running",
    job: "ADD_LEAD",
    ...overrides,
  }
}

// En mémoire : `storedCandidate` (prisma.ts) relit la base, cette fabrique rend la ligne que lit `findSourcingCandidateById`.
export function sourcingCandidateRow(
  overrides: Partial<SourcingCandidate> = {},
): SourcingCandidate {
  return {
    id: "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9c01",
    companyName: "Acme",
    title: "Mission freelance : agents IA",
    family: "OFFRE_MISSION",
    signalType: "OFFRE_POSTE",
    occurredOn: new Date("2026-11-10"),
    relevance: "HAUTE",
    zone: "PARIS",
    contactName: "Jane Doe",
    contactJobTitle: "CTO",
    matchReason: "Besoin d'agents IA en production",
    sourceUrl: "https://example.com/offres/agents-ia",
    status: "A_TRIER",
    createdAt: new Date("2026-11-20T10:00:00Z"),
    updatedAt: new Date("2026-11-20T10:00:00Z"),
    ...overrides,
  }
}
