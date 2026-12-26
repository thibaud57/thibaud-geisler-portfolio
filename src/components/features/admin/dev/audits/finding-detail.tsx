import { Plus } from "lucide-react"

import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { createCardFromFinding } from "@/components/features/admin/dev/audits/create-finding-card"
import { InlineRecordLink } from "@/components/features/admin/display/record-links"
import { detailHref } from "@/lib/admin/detail-links"
import { ADMIN_DEV_CARDS_PATH, devAuditPagePath } from "@/lib/admin/routes"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { formatShortInstantDate } from "@/lib/date-time"
import {
  AUDIT_NAMES,
  DEV_FINDING_CATEGORY_LABELS,
  DEV_FINDING_FIELD_LABELS as LABELS,
  DEV_FINDING_SEVERITY_ICONS,
  DEV_FINDING_SEVERITY_LABELS,
  findingLocationOf,
  SHOWN_FINDING_STATE_ICONS,
  SHOWN_FINDING_STATE_LABELS,
} from "@/lib/dev/audits"
import { devCardRef } from "@/lib/dev/dev-cards"
import type { FindingRow } from "@/server/queries/dev-audits"

export function findingAuditLink({ audit }: FindingRow) {
  return (
    <InlineRecordLink href={devAuditPagePath(audit.id)}>{AUDIT_NAMES[audit.kind]}</InlineRecordLink>
  )
}

export function findingCardLink(card: NonNullable<FindingRow["card"]>) {
  return (
    <InlineRecordLink href={detailHref(ADMIN_DEV_CARDS_PATH, card.id)}>
      {devCardRef(card.number)}
    </InlineRecordLink>
  )
}

export function buildFindingDetail(finding: FindingRow, onEdit: () => void): DetailContent {
  const { title, category, severity, shownState, card, audit, project, page, detail } = finding

  return {
    title,
    subtitle: joinParts(project.name, AUDIT_NAMES[audit.kind]),
    badges: [
      headerBadge(shownState, SHOWN_FINDING_STATE_LABELS, SHOWN_FINDING_STATE_ICONS),
      headerBadge(severity, DEV_FINDING_SEVERITY_LABELS, DEV_FINDING_SEVERITY_ICONS),
    ],
    sections: [
      {
        rows: [
          { label: LABELS.category, value: DEV_FINDING_CATEGORY_LABELS[category] },
          { label: LABELS.audit, value: findingAuditLink(finding) },
          { label: LABELS.recordedOn, value: formatShortInstantDate(audit.runCreatedAt) },
          ...(page === null ? [] : [{ label: LABELS.page, value: page }]),
          { label: LABELS.path, value: findingLocationOf(finding) },
          { label: LABELS.card, value: card && findingCardLink(card) },
        ],
      },
      // Texte brut d'un agent : ni HTML ni markdown interprétés.
      textSection(LABELS.detail, detail, { preserveLines: true }),
    ],
    onEdit,
    actions:
      shownState === "OUVERT"
        ? [
            {
              key: "card",
              label: "Créer une carte",
              icon: Plus,
              onClick: () => void createCardFromFinding(finding),
            },
          ]
        : [],
  }
}
