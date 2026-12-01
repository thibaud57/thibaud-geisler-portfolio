import { JobBadge } from "@/components/features/admin/agents/JobBadge"
import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { labelBadge, zoneBadge } from "@/components/features/admin/display/badges"
import { ExternalUrl } from "@/components/features/admin/display/ExternalUrl"
import type { LastRun } from "@/lib/agent-jobs/jobs"
import type { SourcingRow, SourcingViewCandidate } from "@/lib/agent-jobs/sourcing-view"
import {
  CANDIDATE_FAMILY_LABELS,
  CANDIDATE_FIELD_LABELS,
  CANDIDATE_RELEVANCE_LABELS,
} from "@/lib/crm/sourcing-candidates"
import { SIGNAL_FRESHNESS_LABELS } from "@/lib/crm/signals"
import { formatShortInstantDate } from "@/lib/date-time"

// Pertinence, famille et fraîcheur sans glyphe : « Haute » et « Moyenne » en portent déjà pour d'autres énumérations.
export function relevanceBadge({ relevance }: SourcingViewCandidate) {
  return labelBadge(CANDIDATE_RELEVANCE_LABELS[relevance])
}

export function familyBadge({ family }: SourcingViewCandidate) {
  return labelBadge(CANDIDATE_FAMILY_LABELS[family])
}

export function freshnessBadge({ freshness }: SourcingViewCandidate) {
  return labelBadge(freshness ? SIGNAL_FRESHNESS_LABELS[freshness] : null)
}

/** Vue détail en lecture seule : un candidat se trie (garder, écarter), il ne s'édite pas. */
export function buildSourcingDetail(
  { candidate, run }: SourcingRow,
  onOpenThread: (run: LastRun) => void,
): DetailContent {
  return {
    title: candidate.companyName,
    subtitle: candidate.title,
    badges: [headerBadge(candidate.relevance, CANDIDATE_RELEVANCE_LABELS)],
    sections: [
      {
        title: CANDIDATE_FIELD_LABELS.name,
        rows: [
          { label: CANDIDATE_FIELD_LABELS.family, value: familyBadge(candidate) },
          { label: CANDIDATE_FIELD_LABELS.freshness, value: freshnessBadge(candidate) },
          { label: CANDIDATE_FIELD_LABELS.zone, value: zoneBadge(candidate) },
          {
            label: CANDIDATE_FIELD_LABELS.createdAt,
            value: formatShortInstantDate(candidate.createdAt),
          },
          {
            label: CANDIDATE_FIELD_LABELS.run,
            value: run ? (
              <JobBadge
                run={run}
                onOpen={() => {
                  onOpenThread(run)
                }}
              />
            ) : null,
          },
        ],
      },
      {
        title: CANDIDATE_FIELD_LABELS.contact,
        rows: [
          { label: CANDIDATE_FIELD_LABELS.contactName, value: candidate.contactName },
          { label: CANDIDATE_FIELD_LABELS.contactJobTitle, value: candidate.contactJobTitle },
        ],
      },
      textSection(CANDIDATE_FIELD_LABELS.matchReason, candidate.matchReason),
      {
        title: CANDIDATE_FIELD_LABELS.sourceUrl,
        rows: [{ value: <ExternalUrl url={candidate.sourceUrl} />, fullWidth: true }],
      },
    ],
  }
}
