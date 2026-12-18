import type { ReactNode } from "react"
import { ExternalLink, FileDown } from "lucide-react"

import {
  rowActionsColumn,
  type TableCardColumn,
} from "@/components/features/admin/detail/TableCard"
import { DeleteActivityReportDialog } from "@/components/features/admin/missions/cra/DeleteActivityReportDialog"
import { ToolKindGlyph } from "@/components/features/admin/missions/cra/ToolKindGlyph"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { cn } from "@/lib/utils"
import { activityReportPdfPath } from "@/lib/admin/routes"
import { buildGuardedAssetUrl } from "@/lib/assets"
import { formatDays } from "@/lib/crm/opportunities"
import { formatDateOnly, formatMonthYear } from "@/lib/date-time"
import { reportRowsOf } from "@/lib/missions/activity-report-content"
import { ACTIVITY_REPORT_FIELD_LABELS as LABELS } from "@/lib/missions/activity-reports"
import { STANDALONE_LINK_CLASS } from "@/lib/typography"
import type { ClientMissionReport } from "@/server/queries/missions"

const WIDTHS = {
  month: 144,
  sentAt: 112,
  workedDays: 80,
  pdf: 96,
  // Les relevés passent à la ligne plutôt que d'élargir la colonne.
  documents: 256,
} as const

function reportDocumentsCell(report: ClientMissionReport): ReactNode {
  const rows = reportRowsOf(report)
  // Aucun relevé à montrer : `CardTable` pose son `EmptyValue`.
  if (rows.length === 0) return null

  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1" style={{ maxWidth: WIDTHS.documents }}>
      {rows.map((row) =>
        row.kind === "deposited" ? (
          <a
            key={row.documentId}
            href={buildGuardedAssetUrl(row.fileKey)}
            target="_blank"
            rel="noopener noreferrer"
            className={cn("inline-flex items-center gap-1.5", STANDALONE_LINK_CLASS)}
          >
            {/* Outil retiré : son type n'est plus connu, le lien garde son icône. */}
            {row.toolKind ? (
              <ToolKindGlyph kind={row.toolKind} focusable={false} />
            ) : (
              <ExternalLink aria-hidden className="size-4" />
            )}
            {row.label}
          </a>
        ) : (
          <span key={row.toolId} className="inline-flex items-center gap-1.5 text-warning">
            <ToolKindGlyph kind={row.toolKind} />
            {row.label} manquant
          </span>
        ),
      )}
    </div>
  )
}

export function activityReportColumns({
  onEdit,
}: {
  onEdit: (report: ClientMissionReport) => void
}): TableCardColumn<ClientMissionReport>[] {
  return [
    {
      key: "month",
      header: LABELS.month,
      width: WIDTHS.month,
      cell: (report) => (
        <span className="font-medium whitespace-nowrap">{formatMonthYear(report.month)}</span>
      ),
    },
    {
      key: "sentAt",
      header: LABELS.sentAt,
      width: WIDTHS.sentAt,
      cell: (report) =>
        report.sentAt ? (
          <span className="whitespace-nowrap text-muted-foreground tabular-nums">
            {formatDateOnly(report.sentAt)}
          </span>
        ) : (
          <span className="text-muted-foreground">Brouillon</span>
        ),
    },
    {
      key: "workedDays",
      header: LABELS.workedDays,
      width: WIDTHS.workedDays,
      align: "end",
      cell: (report) => (
        <span className="whitespace-nowrap tabular-nums">{formatDays(report.workedDays)}</span>
      ),
    },
    {
      key: "pdf",
      header: "CRA",
      width: WIDTHS.pdf,
      cell: (report) => (
        <a
          href={activityReportPdfPath(report.id)}
          download
          aria-label={`PDF du CRA de ${formatMonthYear(report.month)}`}
          className={cn("inline-flex items-center gap-1.5", STANDALONE_LINK_CLASS)}
        >
          <FileDown aria-hidden className="size-4" />
          PDF
        </a>
      ),
    },
    {
      key: "documents",
      header: "Relevés",
      width: WIDTHS.documents,
      cell: reportDocumentsCell,
    },
    rowActionsColumn((report) => (
      <>
        <EditRowButton
          label={`Modifier ${formatMonthYear(report.month)}`}
          onClick={() => {
            onEdit(report)
          }}
        />
        <DeleteActivityReportDialog
          report={{ id: report.id, name: formatMonthYear(report.month) }}
        />
      </>
    )),
  ]
}
