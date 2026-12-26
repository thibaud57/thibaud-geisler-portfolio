"use client"

import { useCallback, useMemo, useState } from "react"
import { ListTodo } from "lucide-react"

import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import {
  CardViews,
  cardViewsBody,
  CardViewsToolbar,
  type CardView,
} from "@/components/features/admin/detail/card-views"
import { CardTable } from "@/components/features/admin/detail/TableCard"
import { useEditableRowDetail } from "@/components/features/admin/detail/use-editable-row-detail"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { WorkstreamFormDialog } from "@/components/features/admin/missions/workstreams/WorkstreamFormDialog"
import { WorkstreamsBoard } from "@/components/features/admin/missions/workstreams/WorkstreamsBoard"
import { buildWorkstreamDetail } from "@/components/features/admin/missions/workstreams/workstream-detail"
import { workstreamColumns } from "@/components/features/admin/missions/workstreams/workstream-columns"
import { filteredEmptyContent } from "@/components/features/admin/table/EmptyState"
import { enumFacet } from "@/components/features/admin/table/table-cells"
import { useFacetedSearch } from "@/components/features/admin/table/use-faceted-search"
import { WorkstreamPriority, WorkstreamType } from "@/generated/prisma/browser"
import type { Facet } from "@/lib/admin/facets"
import { DEFAULT_PAGE_SIZE } from "@/lib/admin/pagination"
import { matchesQuery } from "@/lib/admin/search"
import type { OpportunityId } from "@/lib/ids"
import { WORKSTREAM_BOARD_ORDER } from "@/lib/missions/workstream-view"
import {
  WORKSTREAM_FIELD_LABELS as LABELS,
  WORKSTREAM_PRIORITY_LABELS,
  WORKSTREAM_STATUS_LABELS,
  WORKSTREAM_TYPE_LABELS,
} from "@/lib/missions/workstreams"
import type { WorkstreamDetail } from "@/server/queries/workstreams"

const FACETS: readonly Facet<WorkstreamDetail>[] = [
  enumFacet(
    "status",
    LABELS.status,
    WORKSTREAM_BOARD_ORDER,
    WORKSTREAM_STATUS_LABELS,
    (row: WorkstreamDetail) => row.status,
  ),
  enumFacet(
    "priority",
    LABELS.priority,
    Object.values(WorkstreamPriority),
    WORKSTREAM_PRIORITY_LABELS,
    (row: WorkstreamDetail) => row.priority,
  ),
  enumFacet(
    "types",
    LABELS.types,
    Object.values(WorkstreamType),
    WORKSTREAM_TYPE_LABELS,
    (row: WorkstreamDetail) => row.types,
  ),
]

const matchesTitle = (row: WorkstreamDetail, search: string): boolean =>
  matchesQuery(search, row.title)

interface Props {
  clientName: string
  // Sous-titre du détail : « via <ESN> » quand la mission passe par un intermédiaire.
  via: string | null
  opportunityId: OpportunityId
  workstreams: readonly WorkstreamDetail[]
}

export function WorkstreamsCard({ clientName, via, opportunityId, workstreams }: Props) {
  const [view, setView] = useState<CardView>("table")
  const {
    search,
    setSearch,
    page,
    setPage,
    rowsPerPage,
    setRowsPerPage,
    facetSelections,
    filteredRows,
    facetGroups,
    toggleFacet,
    resetFacets,
  } = useFacetedSearch({
    rows: workstreams,
    matchesSearch: matchesTitle,
    facets: FACETS,
    pageSize: DEFAULT_PAGE_SIZE,
  })

  const build = useCallback(
    (
      workstream: WorkstreamDetail,
      { onEdit, open }: { onEdit: () => void; open: (row: WorkstreamDetail) => void },
    ) =>
      buildWorkstreamDetail(workstream, {
        clientName,
        via,
        onEdit,
        onOpen: (id) => {
          const linked = workstreams.find((row) => row.id === id)
          if (linked) open(linked)
        },
      }),
    [clientName, via, workstreams],
  )
  const {
    open: openDetail,
    dialog,
    form,
    openForm,
    closeForm,
    reopenAfterSave,
  } = useEditableRowDetail({
    rows: workstreams,
    build,
    entity: "workstream",
  })
  const columns = useMemo(
    () =>
      workstreamColumns<WorkstreamDetail>({
        onEdit: (row) => {
          openForm(row)
        },
      }),
    [openForm],
  )

  const header = (
    <CardHeading
      title="Chantiers"
      description="Le travail réel de la mission, découpé en chantiers."
      action={
        <CreateButton
          label="Nouveau chantier"
          variant="outline"
          size="sm"
          onClick={() => {
            openForm(null)
          }}
        />
      }
    >
      <CardViewsToolbar
        search={{ value: search, onChange: setSearch, placeholder: "Rechercher un chantier" }}
        filters={{
          groups: facetGroups,
          selected: facetSelections,
          onToggle: toggleFacet,
          onReset: resetFacets,
        }}
        label="Vue des chantiers"
      />
    </CardHeading>
  )

  const empty =
    workstreams.length === 0
      ? {
          icon: ListTodo,
          title: "Aucun chantier",
          description: "Aucun chantier pour cette mission. Créez-en un via le bouton ci-dessus.",
        }
      : filteredEmptyContent(ListTodo)

  return (
    <CardViews view={view} onViewChange={setView}>
      <CardTable
        header={header}
        paginated={view === "table"}
        renderBody={cardViewsBody(<WorkstreamsBoard rows={filteredRows} onOpen={openDetail} />)}
        noun="chantier"
        columns={columns}
        rows={filteredRows}
        pagination={{
          page,
          onPageChange: setPage,
          rowsPerPage,
          onRowsPerPageChange: setRowsPerPage,
        }}
        getRowId={(row) => row.id}
        onRowClick={openDetail}
        rowLabel={(row) => row.title}
        empty={empty}
      />
      {dialog}
      {form ? (
        <WorkstreamFormDialog
          key={form.target?.id ?? "new"}
          clientName={clientName}
          opportunityId={opportunityId}
          workstream={form.target}
          others={workstreams.filter((row) => row.id !== form.target?.id)}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) closeForm()
          }}
          onSaved={(id) => {
            reopenAfterSave(workstreams.find((row) => row.id === id))
          }}
        />
      ) : null}
    </CardViews>
  )
}
