import type { ReactNode } from "react"
import { CirclePlus, FolderGit2 } from "lucide-react"

import { FINDING_COLUMN_WIDTHS as WIDTHS } from "@/components/features/admin/dev/audits/audit-table-widths"
import { createCardFromFinding } from "@/components/features/admin/dev/audits/create-finding-card"
import { DeleteFindingDialog } from "@/components/features/admin/dev/audits/DeleteFindingDialog"
import {
  findingAuditLink,
  findingCardLink,
} from "@/components/features/admin/dev/audits/finding-detail"
import { enumBadge, HEADER_BADGE_PROPS } from "@/components/features/admin/display/badges"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import type { Column } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import { actionsColumn, DATE_COLUMN } from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { Badge } from "@/components/ui/badge"
import { formatShortInstantDate } from "@/lib/date-time"
import {
  DEV_FINDING_CATEGORY_LABELS,
  DEV_FINDING_FIELD_LABELS as LABELS,
  DEV_FINDING_SEVERITIES,
  DEV_FINDING_SEVERITY_ICONS,
  DEV_FINDING_SEVERITY_LABELS,
  SHOWN_FINDING_STATE_ICONS,
  SHOWN_FINDING_STATE_LABELS,
} from "@/lib/dev/audits"
import type { FindingRow } from "@/server/queries/dev-audits"

// La carte d'un constat, ou le bouton qui la crée tant qu'il est ouvert.
function cardCell(finding: FindingRow) {
  if (finding.card) return findingCardLink(finding.card)
  if (finding.shownState !== "OUVERT") return null
  return (
    <RowActionButton
      aria-label={`Créer une carte pour ${finding.title}`}
      onClick={() => void createCardFromFinding(finding)}
    >
      <CirclePlus className="size-4" />
    </RowActionButton>
  )
}

/** Titre d'un constat, son chemin dessous, sa catégorie sans lui. */
export function findingTitleCell({ title, path, category }: FindingRow, leading?: ReactNode) {
  return (
    <TitleCell
      title={title}
      subtitle={path ?? DEV_FINDING_CATEGORY_LABELS[category]}
      leading={leading}
    />
  )
}

// Nommées une à une : chaque table compose les siennes.
export function findingColumns({ onEdit }: { onEdit: (finding: FindingRow) => void }) {
  return {
    finding: {
      key: "finding",
      header: LABELS.finding,
      width: WIDTHS.finding,
      identity: true,
      sortValue: (finding) => finding.title,
      searchValue: ({ title, path }) => `${title} ${path ?? ""}`,
      cell: (finding) => findingTitleCell(finding, <GlyphTile icon={FolderGit2} />),
    },
    category: {
      key: "category",
      header: LABELS.category,
      width: WIDTHS.category,
      cell: ({ category }) => (
        <Badge {...HEADER_BADGE_PROPS}>{DEV_FINDING_CATEGORY_LABELS[category]}</Badge>
      ),
    },
    audit: {
      key: "audit",
      header: LABELS.audit,
      width: WIDTHS.audit,
      ...DATE_COLUMN,
      sortValue: ({ audit }) => audit.runCreatedAt.getTime(),
      cell: (finding) => (
        <StackedCell
          primary={findingAuditLink(finding)}
          secondary={formatShortInstantDate(finding.audit.runCreatedAt)}
        />
      ),
    },
    severity: {
      key: "severity",
      header: LABELS.severity,
      width: WIDTHS.severity,
      sortValue: ({ severity }) => DEV_FINDING_SEVERITIES.indexOf(severity),
      cell: ({ severity }) =>
        enumBadge(severity, DEV_FINDING_SEVERITY_LABELS, DEV_FINDING_SEVERITY_ICONS),
    },
    state: {
      key: "state",
      header: LABELS.state,
      width: WIDTHS.state,
      cell: ({ shownState }) =>
        enumBadge(shownState, SHOWN_FINDING_STATE_LABELS, SHOWN_FINDING_STATE_ICONS),
    },
    card: {
      key: "card",
      header: LABELS.card,
      width: WIDTHS.card,
      cell: cardCell,
    },
    actions: actionsColumn<FindingRow>((finding) => (
      <>
        <EditRowButton
          label={`Modifier ${finding.title}`}
          onClick={() => {
            onEdit(finding)
          }}
        />
        <DeleteFindingDialog finding={finding} />
      </>
    )),
  } satisfies Record<string, Column<FindingRow>>
}
