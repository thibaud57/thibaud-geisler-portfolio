import type { CandidateFamily, CandidateRelevance, SignalType } from "@/generated/prisma/client"
import { type COMPANY_SIGNAL_TYPES, signalFreshness, type SignalFreshness } from "@/lib/crm/signals"
import { addUtcMonths } from "@/lib/date-time"

export const CANDIDATE_TITLE_MAX_LENGTH = 200
export const CANDIDATE_CONTACT_MAX_LENGTH = 120
export const CANDIDATE_RETENTION_MONTHS = 18

export type CompanySignalType = (typeof COMPANY_SIGNAL_TYPES)[number]

// Un même mot par donnée : colonnes et vue détail lisent cette constante
export const CANDIDATE_FIELD_LABELS = {
  name: "Candidat",
  run: "Run",
  relevance: "Pertinence",
  family: "Famille",
  freshness: "Fraîcheur",
  zone: "Localité",
  contact: "Contact",
  createdAt: "Repéré le",
  contactName: "Nom",
  contactJobTitle: "Poste",
  matchReason: "Raison du match",
  sourceUrl: "Source",
} as const

export const CANDIDATE_FAMILY_LABELS: Readonly<Record<CandidateFamily, string>> = {
  OFFRE_MISSION: "Offre de mission",
  SIGNAL_ENTREPRISE: "Signal entreprise",
}

export const CANDIDATE_RELEVANCE_LABELS: Readonly<Record<CandidateRelevance, string>> = {
  HAUTE: "Haute",
  MOYENNE: "Moyenne",
  FAIBLE: "Faible",
}

export const CANDIDATE_RELEVANCE_RANK: Readonly<Record<CandidateRelevance, number>> = {
  HAUTE: 0,
  MOYENNE: 1,
  FAIBLE: 2,
}

// Un candidat repéré avant cette date est échu
export function candidateRetentionCutoff(now: Date): Date {
  return addUtcMonths(now, -CANDIDATE_RETENTION_MONTHS)
}

export function candidateFreshness(
  candidate: { signalType: SignalType; occurredOn: Date },
  now: Date,
): SignalFreshness | null {
  return signalFreshness({ type: candidate.signalType, occurredOn: candidate.occurredOn }, now)
}
