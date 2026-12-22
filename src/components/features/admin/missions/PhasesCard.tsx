"use client"

import { useCallback, useState } from "react"
import { CalendarRange } from "lucide-react"

import {
  rowActionsColumn,
  TableCard,
  type TableCardColumn,
} from "@/components/features/admin/detail/TableCard"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import { DeletePhaseDialog } from "@/components/features/admin/missions/DeletePhaseDialog"
import { phaseColumns } from "@/components/features/admin/missions/phase-columns"
import { buildPhaseDetail } from "@/components/features/admin/missions/phase-detail"
import { PhaseFormDialog } from "@/components/features/admin/missions/PhaseFormDialog"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import { invoiceDetailHref } from "@/lib/admin/routes"
import { formatDays } from "@/lib/crm/opportunities"
import { formatEuros } from "@/lib/currency"
import type { CompanyId, OpportunityId } from "@/lib/ids"
import {
  contractDocumentLabel,
  contractSignatureLabel,
  phasePeriodLabel,
} from "@/lib/missions/mission-view"
import { PHASE_FIELD_LABELS as LABELS } from "@/lib/missions/phases"
import type { CompanyOption } from "@/server/queries/companies"
import type { ClientMissionPhase, ClientMissionDocument } from "@/server/queries/missions"

// La période sous le nom et le TJM sous le montant : deux colonnes de plus pousseraient les boutons de ligne hors d'un écran de 1280px.
const WIDTHS = { label: 184, amount: 88, document: 224, invoices: 144 } as const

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

  const phaseColumn: TableCardColumn<ClientMissionPhase> = {
    key: "label",
    header: LABELS.label,
    width: WIDTHS.label,
    cell: (phase) => (
      <StackedCell
        strong
        primary={phase.label}
        secondary={<span className="tabular-nums">{phasePeriodLabel(phase)}</span>}
      />
    ),
  }
  const amountColumn: TableCardColumn<ClientMissionPhase> = {
    key: "amount",
    header: LABELS.amount,
    width: WIDTHS.amount,
    align: "end",
    cell: (phase) => {
      const amount = formatEuros(phase.amount)
      const rate = formatEuros(phase.dailyRate)
      const breakdown = `${formatDays(phase.soldDays)} à ${rate} / jour`
      return (
        <FocusableTooltip
          label={breakdown}
          name={`${amount}, ${breakdown}`}
          className="flex-col items-end rounded-sm tabular-nums"
        >
          {amount}
          <span className="text-xs text-muted-foreground">{rate}</span>
        </FocusableTooltip>
      )
    },
  }
  const documentColumn: TableCardColumn<ClientMissionPhase> = {
    key: "document",
    header: LABELS.document,
    width: WIDTHS.document,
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
  const invoicesColumn: TableCardColumn<ClientMissionPhase> = {
    key: "invoices",
    header: LABELS.invoices,
    width: WIDTHS.invoices,
    cell: (phase) => (
      <BadgeList
        labels={phase.invoices.map(({ id, number }) => ({
          key: id,
          label: number,
          href: invoiceDetailHref(id),
        }))}
        max={1}
        noun="factures"
      />
    ),
  }
  const read = phaseColumns<ClientMissionPhase>()
  const columns: readonly TableCardColumn<ClientMissionPhase>[] = [
    phaseColumn,
    read.days,
    amountColumn,
    documentColumn,
    invoicesColumn,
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
