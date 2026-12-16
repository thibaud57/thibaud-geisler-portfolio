"use client"

import { useCallback, useMemo, useState } from "react"
import { FileText, Plus } from "lucide-react"

import { CardTable } from "@/components/features/admin/detail/TableCard"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { buildActivityReportDetail } from "@/components/features/admin/missions/cra/activity-report-detail"
import { activityReportColumns } from "@/components/features/admin/missions/cra/activity-report-columns"
import { ActivityReportFormDialog } from "@/components/features/admin/missions/cra/ActivityReportFormDialog"
import { WorkedDaysChart } from "@/components/features/admin/missions/cra/WorkedDaysChart"
import { CompactLabel, PHONE_COMPACT_BUTTONS } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatMonthYear } from "@/lib/date-time"
import type { PersonId } from "@/lib/ids"
import { toolLabelOf } from "@/lib/missions/activity-report-content"
import type { WorkstreamPeriodItems } from "@/lib/missions/workstreams"
import { cn } from "@/lib/utils"
import type { ClientMission, ClientMissionReport } from "@/server/queries/missions"

interface Props {
  clientName: string
  mission: ClientMission
  candidates: readonly { id: PersonId; name: string; companyName: string | null }[]
  periodItems: readonly WorkstreamPeriodItems[]
}

const TOOL_LIST = new Intl.ListFormat("fr", { type: "conjunction" })

const toolsHint = (toolNames: readonly string[]): string =>
  toolNames.length > 0
    ? `Relevés attendus par ce client : ${TOOL_LIST.format(toolNames)}. Ils se déclarent dans sa fiche entreprise.`
    : "Ce client n'impose aucun outil de relevé : à déclarer dans sa fiche entreprise."

export function ActivityReportsCard({ clientName, mission, candidates, periodItems }: Props) {
  // undefined : formulaire fermé ; target null : création. Le détail ne se rouvre qu'après un
  // « Modifier » venu de lui (`fromDetail`), pas depuis le crayon de la table.
  const [form, setForm] = useState<
    { target: ClientMissionReport | null; fromDetail: boolean } | undefined
  >(undefined)

  // Du plus récent au plus ancien : le premier est celui dont la création reprend les destinataires.
  const reports = useMemo(
    () => mission.activityReports.toSorted((a, b) => b.month.getTime() - a.month.getTime()),
    [mission.activityReports],
  )
  const build = useCallback(
    (report: ClientMissionReport) =>
      buildActivityReportDetail(report, {
        clientName,
        phaseLabel: mission.phases.find((phase) => phase.id === report.phaseId)?.label ?? "",
        onEdit: () => {
          setForm({ target: report, fromDetail: true })
        },
      }),
    [clientName, mission.phases],
  )
  const { open: openDetail, dialog } = useRowDetail({
    rows: reports,
    build,
    entity: "activity-report",
  })
  const columns = useMemo(
    () =>
      activityReportColumns({
        onEdit: (report) => {
          setForm({ target: report, fromDetail: false })
        },
      }),
    [],
  )
  const openCreation = () => {
    setForm({ target: null, fromDetail: false })
  }

  const header = (
    <CardHeader className={cn("flex flex-col items-stretch gap-3", PHONE_COMPACT_BUTTONS)}>
      <div className="flex w-full flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-50 flex-1 flex-col gap-1">
          <CardTitle>Comptes-rendus d&apos;activité</CardTitle>
          <CardDescription>
            Un CRA par mois. Les jours travaillés sont la quantité facturée.{" "}
            {toolsHint(mission.expectedTools.map(toolLabelOf(mission.expectedTools)))}
          </CardDescription>
        </div>
        <Button type="button" size="sm" className="ml-auto shrink-0" onClick={openCreation}>
          <Plus aria-hidden data-icon="inline-start" />
          <CompactLabel>Nouveau CRA</CompactLabel>
        </Button>
      </div>
    </CardHeader>
  )

  return (
    <>
      {reports.length > 0 ? <WorkedDaysChart reports={reports} /> : null}
      <CardTable
        header={header}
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
      {form !== undefined ? (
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
          // Après la fermeture du formulaire : un dialog ne s'ouvre pas pendant que Radix libère le body.
          onSaved={(id) => {
            const saved = reports.find((report) => report.id === id)
            if (!saved || !form.fromDetail) return
            window.setTimeout(() => {
              openDetail(saved)
            }, 0)
          }}
          onOpenChange={(isOpen) => {
            if (!isOpen) setForm(undefined)
          }}
        />
      ) : null}
    </>
  )
}
