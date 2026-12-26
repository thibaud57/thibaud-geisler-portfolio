"use client"

import { useCallback, useMemo, useState } from "react"
import { FileText, Plus } from "lucide-react"

import { InvoiceFormDialog } from "@/components/features/admin/comptabilite/facturation/InvoiceFormDialog"
import { TableCard } from "@/components/features/admin/detail/TableCard"
import { useEditableRowDetail } from "@/components/features/admin/detail/use-editable-row-detail"
import { buildActivityReportDetail } from "@/components/features/admin/missions/cra/activity-report-detail"
import { activityReportColumns } from "@/components/features/admin/missions/cra/activity-report-columns"
import { ActivityReportFormDialog } from "@/components/features/admin/missions/cra/ActivityReportFormDialog"
import { WorkedDaysChart } from "@/components/features/admin/missions/cra/WorkedDaysChart"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { formatDays } from "@/lib/crm/opportunities"
import { formatMonthYear, formatYear } from "@/lib/date-time"
import type { ActivityReportId, PersonId } from "@/lib/ids"
import { toolLabelOf } from "@/lib/missions/activity-report-content"
import type { WorkstreamPeriodItems } from "@/lib/missions/workstreams"
import type { InvoiceFormContext } from "@/server/queries/comptabilite"
import type { ClientMission, ClientMissionReport } from "@/server/queries/missions"

interface Props {
  clientName: string
  mission: ClientMission
  candidates: readonly { id: PersonId; name: string; companyName: string | null }[]
  periodItems: readonly WorkstreamPeriodItems[]
  invoiceFormContext: InvoiceFormContext
}

const TOOL_LIST = new Intl.ListFormat("fr", { type: "conjunction" })

const reportsHint = (toolNames: readonly string[]): string =>
  toolNames.length > 0
    ? `Un CRA par mois, relevés attendus : ${TOOL_LIST.format(toolNames)}.`
    : "Un CRA par mois."

function yearTotal(reports: readonly ClientMissionReport[]): string {
  const workedDays = reports.reduce((total, report) => total + report.workedDays, 0)
  return `${reports.length} CRA · ${formatDays(workedDays)}`
}

export function ActivityReportsCard({
  clientName,
  mission,
  candidates,
  periodItems,
  invoiceFormContext,
}: Props) {
  const [invoicing, setInvoicing] = useState<ActivityReportId | null>(null)

  // Du plus récent au plus ancien : le premier est celui dont la création reprend les destinataires.
  const reports = useMemo(
    () => mission.activityReports.toSorted((a, b) => b.month.getTime() - a.month.getTime()),
    [mission.activityReports],
  )
  const build = useCallback(
    (report: ClientMissionReport, { onEdit }: { onEdit: () => void }) =>
      buildActivityReportDetail(report, {
        clientName,
        phaseLabel: mission.phases.find((phase) => phase.id === report.phaseId)?.label ?? "",
        onEdit,
      }),
    [clientName, mission.phases],
  )
  const {
    open: openDetail,
    dialog,
    form,
    openForm,
    closeForm,
    reopenAfterSave,
  } = useEditableRowDetail({
    rows: reports,
    build,
    entity: "activity-report",
  })
  const columns = useMemo(
    () =>
      activityReportColumns({
        onEdit: openForm,
        onInvoice: (report) => {
          setInvoicing(report.id)
        },
      }),
    [openForm],
  )
  const openCreation = () => {
    openForm(null)
  }

  return (
    <>
      {reports.length > 0 ? <WorkedDaysChart reports={reports} /> : null}
      <TableCard
        title="Comptes-rendus d'activité"
        description={reportsHint(mission.expectedTools.map(toolLabelOf(mission.expectedTools)))}
        action={
          <Button type="button" variant="outline" size="sm" onClick={openCreation}>
            <Plus aria-hidden data-icon="inline-start" />
            <CompactLabel>Nouveau CRA</CompactLabel>
          </Button>
        }
        groups={{ keyOf: (report) => formatYear(report.month), meta: yearTotal }}
        noun="CRA"
        columns={columns}
        rows={reports}
        getRowId={(report) => report.id}
        onRowClick={openDetail}
        rowLabel={(report) => formatMonthYear(report.month)}
        empty={{
          icon: FileText,
          title: "Aucun CRA",
          description: "Aucun CRA pour cette mission. Créez-en un via le bouton ci-dessus.",
        }}
      />
      {dialog}
      {invoicing ? (
        <InvoiceFormDialog
          key={invoicing}
          invoice={null}
          context={invoiceFormContext}
          lockedReportId={invoicing}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setInvoicing(null)
          }}
        />
      ) : null}
      {form ? (
        <ActivityReportFormDialog
          key={form.target?.id ?? "new"}
          opportunityId={mission.id}
          clientName={clientName}
          report={form.target}
          phases={mission.phases}
          candidates={candidates}
          previousRecipientIds={reports[0]?.recipients.map((recipient) => recipient.id) ?? []}
          periodItems={periodItems}
          open
          onSaved={(id) => {
            reopenAfterSave(reports.find((report) => report.id === id))
          }}
          onOpenChange={(isOpen) => {
            if (!isOpen) closeForm()
          }}
        />
      ) : null}
    </>
  )
}
