"use client"

import { useCallback, useState } from "react"
import { CalendarRange } from "lucide-react"

import { TableCard, type TableCardColumn } from "@/components/features/admin/detail/TableCard"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { ProgressCircle } from "@/components/features/admin/display/ProgressCircle"
import { DeletePhaseDialog } from "@/components/features/admin/missions/DeletePhaseDialog"
import { buildPhaseDetail } from "@/components/features/admin/missions/phase-detail"
import { PhaseFormDialog } from "@/components/features/admin/missions/PhaseFormDialog"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import { ACTIONS_COLUMN_WIDTH } from "@/lib/admin/table-widths"
import { formatEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import type { CompanyId, OpportunityId } from "@/lib/ids"
import {
  contractDocumentLabel,
  contractSignatureLabel,
  dayProgressLabel,
} from "@/lib/missions/mission-view"
import {
  PHASE_FIELD_LABELS as LABELS,
  PHASE_STATUS_ICONS,
  PHASE_STATUS_LABELS,
} from "@/lib/missions/phases"
import type { CompanyOption } from "@/server/queries/companies"
import type { ClientMissionPhase, ClientMissionDocument } from "@/server/queries/missions"

const WIDTHS = {
  label: 112,
  // La plage de dates en mono a besoin de cette largeur.
  period: 216,
  dailyRate: 104,
  // L'anneau seul, le chiffre étant dans son infobulle.
  days: 64,
  amount: 112,
  // Se tronque avec son infobulle : la table tient dans la card à 1280 px de fenêtre.
  contract: 160,
  status: 120,
} as const

interface Props {
  clientName: string
  opportunityId: OpportunityId
  proposedContractorId: CompanyId | null
  phases: readonly ClientMissionPhase[]
  documents: readonly ClientMissionDocument[]
  companies: readonly CompanyOption[]
}

export function PhasesCard({
  clientName,
  opportunityId,
  proposedContractorId,
  phases,
  documents,
  companies,
}: Props) {
  const [editing, setEditing] = useState<ClientMissionPhase | null>(null)

  const formProps = { clientName, opportunityId, proposedContractorId, documents, companies }

  const build = useCallback(
    (phase: ClientMissionPhase) =>
      buildPhaseDetail(phase, clientName, () => {
        setEditing(phase)
      }),
    [clientName],
  )
  const { open, dialog } = useRowDetail({
    rows: phases,
    build,
    inUrl: false,
    entity: "phase",
  })

  const columns: readonly TableCardColumn<ClientMissionPhase>[] = [
    {
      key: "label",
      header: LABELS.label,
      width: WIDTHS.label,
      cell: (phase) => <span className="font-medium">{phase.label}</span>,
    },
    {
      key: "period",
      header: LABELS.period,
      width: WIDTHS.period,
      cell: (phase) => (
        <span className="text-muted-foreground tabular-nums">
          {formatDateOnly(phase.startDate)} → {formatDateOnly(phase.endDate)}
        </span>
      ),
    },
    {
      key: "dailyRate",
      header: LABELS.dailyRate,
      width: WIDTHS.dailyRate,
      align: "end",
      cell: (phase) => <span className="tabular-nums">{formatEuros(phase.dailyRate)}</span>,
    },
    {
      key: "days",
      header: LABELS.days,
      width: WIDTHS.days,
      align: "end",
      cell: (phase) => (
        <ProgressCircle
          value={phase.consumedDays}
          max={phase.soldDays}
          label={dayProgressLabel(phase.consumedDays, phase.soldDays)}
        />
      ),
    },
    {
      key: "amount",
      header: LABELS.amount,
      width: WIDTHS.amount,
      align: "end",
      cell: (phase) => <span className="tabular-nums">{formatEuros(phase.amount)}</span>,
    },
    {
      key: "contract",
      header: LABELS.contract,
      width: WIDTHS.contract,
      cell: (phase) => (
        <div className="text-muted-foreground" style={{ maxWidth: WIDTHS.contract }}>
          {/* Le cocontractant se lit dans le détail de la phase : ici il répéterait le badge « via ». */}
          <StackedCell
            primary={phase.document ? contractDocumentLabel(phase.document) : <EmptyValue />}
            secondary={phase.document ? contractSignatureLabel(phase.document) : null}
          />
        </div>
      ),
    },
    {
      key: "status",
      header: LABELS.status,
      width: WIDTHS.status,
      cell: (phase) => (
        <EnumBadge
          label={PHASE_STATUS_LABELS[phase.status]}
          icon={PHASE_STATUS_ICONS[phase.status]}
        />
      ),
    },
    {
      key: "actions",
      header: LABELS.actions,
      width: ACTIONS_COLUMN_WIDTH,
      align: "end",
      rowActions: true,
      cell: (phase) => (
        <span className="inline-flex">
          <PhaseFormDialog phase={phase} {...formProps} />
          <DeletePhaseDialog phase={phase} />
        </span>
      ),
    },
  ]

  return (
    <>
      <TableCard
        title="Phases contractuelles"
        description="Une phase porte sa période, son TJM et son contrat. Tout le reste s'y rattache : jours du CRA, factures."
        action={<PhaseFormDialog phase={null} {...formProps} />}
        noun="phase"
        columns={columns}
        rows={phases}
        getRowId={(phase) => phase.id}
        onRowClick={open}
        rowLabel={(phase) => phase.label}
        empty={{
          icon: CalendarRange,
          title: "Aucune phase",
          description: "Aucune phase contractuelle. Créez-en une via le bouton ci-dessus.",
        }}
      />
      {dialog}
      {editing ? (
        <PhaseFormDialog
          key={editing.id}
          phase={editing}
          {...formProps}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setEditing(null)
          }}
        />
      ) : null}
    </>
  )
}
