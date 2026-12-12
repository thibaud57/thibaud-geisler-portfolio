import { FileDown } from "lucide-react"

import type { DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { markdownSection } from "@/components/features/admin/detail/detail-sections"
import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { ActivityReportDocumentsBlock } from "@/components/features/admin/missions/cra/ActivityReportDocumentsBlock"
import { activityReportPdfPath } from "@/lib/admin/routes"
import { formatDayCount, formatDays } from "@/lib/crm/opportunities"
import { formatDateOnly, formatMonthYear } from "@/lib/date-time"
import { reportRowsOf } from "@/lib/missions/activity-report-content"
import { ACTIVITY_REPORT_FIELD_LABELS as LABELS } from "@/lib/missions/activity-reports"
import type { ClientMissionReport } from "@/server/queries/missions"

interface Context {
  clientName: string
  // Libellé de la phase du CRA, tiré des phases de la mission.
  phaseLabel: string
  onEdit: () => void
}

const RECEIPTS_TITLE = "Relevés"

export function buildActivityReportDetail(
  report: ClientMissionReport,
  { clientName, phaseLabel, onEdit }: Context,
): DetailContent {
  const month = formatMonthYear(report.month)
  const sentLabel = report.sentAt ? `Envoyé le ${formatDateOnly(report.sentAt)}` : "Brouillon"
  const daysLabel = `${formatDayCount(report.workedDays)} ${report.workedDays >= 2 ? "jours" : "jour"} travaillés`
  const depositedCount = reportRowsOf(report).filter(
    (row) => row.kind === "deposited" && row.toolId !== null,
  ).length

  return {
    title: `${clientName} · CRA ${month}`,
    subtitle: `${sentLabel} · ${daysLabel}`,
    sections: [
      {
        title: "CRA",
        rows: [
          { label: LABELS.month, value: month },
          { label: LABELS.phaseId, value: phaseLabel },
          { label: LABELS.workedDays, value: formatDays(report.workedDays) },
          { label: LABELS.sentAt, value: formatDateOnly(report.sentAt) },
          {
            label: LABELS.recipientIds,
            value:
              report.recipients.length === 0 ? null : (
                <BadgeList
                  labels={report.recipients.map((recipient) => ({
                    key: recipient.id,
                    label: recipient.companyName
                      ? `${recipient.name} · ${recipient.companyName}`
                      : recipient.name,
                    href: null,
                  }))}
                  noun="destinataires"
                  max={Infinity}
                />
              ),
            fullWidth: true,
          },
        ],
      },
      {
        title: RECEIPTS_TITLE,
        meta:
          report.expectedTools.length > 0
            ? `${depositedCount} sur ${report.expectedTools.length}`
            : undefined,
        rows: [{ value: <ActivityReportDocumentsBlock report={report} />, fullWidth: true }],
      },
      markdownSection(LABELS.content, report.content),
    ],
    onEdit,
    linkActions: [
      {
        key: "export-pdf",
        label: "Exporter le PDF",
        icon: FileDown,
        href: activityReportPdfPath(report.id),
        download: true,
      },
    ],
  }
}
