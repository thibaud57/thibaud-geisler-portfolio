import type { ReactNode } from "react"
import { ExternalLink, FileDown, TriangleAlert } from "lucide-react"

import {
  rowActionsColumn,
  type TableCardColumn,
} from "@/components/features/admin/detail/TableCard"
import { DeleteActivityReportDialog } from "@/components/features/admin/missions/cra/DeleteActivityReportDialog"
import { ToolKindGlyph } from "@/components/features/admin/missions/cra/ToolKindGlyph"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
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
  workedDays: 128,
  pdf: 96,
  // Les relevés passent à la ligne plutôt que d'élargir la colonne.
  documents: 256,
} as const

// Le glyphe d'alerte remplace celui du type : « manquant » reste en infobulle et pour les lecteurs d'écran.
function MissingDocument({ label }: { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className="inline-flex items-center gap-1.5 rounded-sm text-warning outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <TriangleAlert aria-hidden className="size-4" />
          {label}
          <span className="sr-only">{" manquant"}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>manquant</TooltipContent>
    </Tooltip>
  )
}

function reportDocumentsCell(report: ClientMissionReport): ReactNode {
  const rows = reportRowsOf(report)
  // Aucun relevé à montrer : `CardTable` pose son `EmptyValue`.
  if (rows.length === 0) return null

  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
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
          <MissingDocument key={row.toolId} label={row.label} />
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
      header: LABELS.pdf,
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
      header: LABELS.documents,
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
