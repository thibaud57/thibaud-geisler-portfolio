"use client"

import { useCallback, useState } from "react"
import { CalendarRange } from "lucide-react"

import {
  rowActionsColumn,
  TableCard,
  type TableCardColumn,
} from "@/components/features/admin/detail/TableCard"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { DeletePhaseDialog } from "@/components/features/admin/missions/DeletePhaseDialog"
import { phaseColumns } from "@/components/features/admin/missions/phase-columns"
import { buildPhaseDetail } from "@/components/features/admin/missions/phase-detail"
import { PhaseFormDialog } from "@/components/features/admin/missions/PhaseFormDialog"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import type { CompanyId, OpportunityId } from "@/lib/ids"
import { contractDocumentLabel, contractSignatureLabel } from "@/lib/missions/mission-view"
import { PHASE_FIELD_LABELS as LABELS } from "@/lib/missions/phases"
import type { CompanyOption } from "@/server/queries/companies"
import type { ClientMissionPhase, ClientMissionDocument } from "@/server/queries/missions"

// La pièce se tronque avec son infobulle.
const DOCUMENT_WIDTH = 160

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

  const documentColumn: TableCardColumn<ClientMissionPhase> = {
    key: "document",
    header: LABELS.document,
    width: DOCUMENT_WIDTH,
    cell: (phase) => (
      <div className="text-muted-foreground">
        {/* Le cocontractant se lit dans le détail de la phase : ici il répéterait le badge « via ». */}
        <StackedCell
          primary={phase.document ? contractDocumentLabel(phase.document) : <EmptyValue />}
          secondary={phase.document ? contractSignatureLabel(phase.document) : null}
        />
      </div>
    ),
  }
  const read = phaseColumns<ClientMissionPhase>()
  const columns: readonly TableCardColumn<ClientMissionPhase>[] = [
    read.label,
    read.period,
    read.days,
    read.dailyRate,
    read.amount,
    documentColumn,
    read.status,
    rowActionsColumn((phase) => (
      <>
        <PhaseFormDialog phase={phase} {...formProps} />
        <DeletePhaseDialog phase={phase} />
      </>
    )),
  ]

  return (
    <>
      <TableCard
        title="Phases contractuelles"
        description="Période, TJM et pièce contractuelle de chaque phase."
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
