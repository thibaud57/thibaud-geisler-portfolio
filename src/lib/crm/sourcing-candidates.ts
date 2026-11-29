import type { SignalType } from "@/generated/prisma/client"
import {
  addUtcMonths,
  type COMPANY_SIGNAL_TYPES,
  signalFreshness,
  type SignalFreshness,
} from "@/lib/crm/signals"

export const CANDIDATE_TITLE_MAX_LENGTH = 200
export const CANDIDATE_CONTACT_MAX_LENGTH = 120
export const CANDIDATE_RETENTION_MONTHS = 18

export type CompanySignalType = (typeof COMPANY_SIGNAL_TYPES)[number]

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
