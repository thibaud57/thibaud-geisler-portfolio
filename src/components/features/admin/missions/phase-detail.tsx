import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { CompanyLink } from "@/components/features/admin/display/record-links"
import { formatEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import { buildGuardedAssetUrl } from "@/lib/assets"
import { formatDays } from "@/lib/crm/opportunities"
import { CONTRACT_DOCUMENT_FIELD_LABELS } from "@/lib/missions/contract-documents"
import { contractDocumentLabel } from "@/lib/missions/mission-view"
import {
  PHASE_FIELD_LABELS as LABELS,
  PHASE_STATUS_ICONS,
  PHASE_STATUS_LABELS,
} from "@/lib/missions/phases"
import { STANDALONE_LINK_CLASS } from "@/lib/typography"
import type { ClientMissionPhase } from "@/server/queries/missions"

export function buildPhaseDetail(
  phase: ClientMissionPhase,
  clientName: string,
  onEdit: () => void,
): DetailContent {
  const { document } = phase

  return {
    title: `${clientName} · ${phase.label}`,
    subtitle: `${formatDateOnly(phase.startDate)} → ${formatDateOnly(phase.endDate)}`,
    badges: [headerBadge(phase.status, PHASE_STATUS_LABELS, PHASE_STATUS_ICONS)],
    sections: [
      {
        title: LABELS.label,
        rows: [
          { label: LABELS.soldDays, value: formatDays(phase.soldDays) },
          {
            label: LABELS.consumedDays,
            value: `${formatDays(phase.consumedDays)} (somme des CRA)`,
          },
          { label: LABELS.remainingDays, value: formatDays(phase.soldDays - phase.consumedDays) },
          { label: LABELS.dailyRate, value: `${formatEuros(phase.dailyRate)} / jour HT` },
          { label: LABELS.soldAmount, value: formatEuros(phase.amount) },
        ],
      },
      {
        title: LABELS.document,
        rows: [
          { label: LABELS.contractorId, value: <CompanyLink company={phase.contractor} /> },
          { label: LABELS.document, value: document && contractDocumentLabel(document) },
          {
            label: CONTRACT_DOCUMENT_FIELD_LABELS.signedAt,
            value: document?.signedAt ? formatDateOnly(document.signedAt) : null,
          },
          {
            label: CONTRACT_DOCUMENT_FIELD_LABELS.file,
            value: document?.fileKey ? (
              <a
                href={buildGuardedAssetUrl(document.fileKey)}
                target="_blank"
                rel="noopener noreferrer"
                className={STANDALONE_LINK_CLASS}
              >
                {document.fileName ?? document.fileKey}
              </a>
            ) : null,
          },
        ],
      },
    ],
    onEdit,
  }
}
