"use client"

import { useCallback, useMemo, useState } from "react"
import { ListTodo, Plus } from "lucide-react"

import { CardTable } from "@/components/features/admin/detail/TableCard"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { WorkstreamFormDialog } from "@/components/features/admin/missions/workstreams/WorkstreamFormDialog"
import { WorkstreamsBoard } from "@/components/features/admin/missions/workstreams/WorkstreamsBoard"
import { buildWorkstreamDetail } from "@/components/features/admin/missions/workstreams/workstream-detail"
import { workstreamColumns } from "@/components/features/admin/missions/workstreams/workstream-columns"
import { FacetFilter } from "@/components/features/admin/table/FacetFilter"
import { SearchInput } from "@/components/features/admin/table/SearchInput"
import { enumFacet } from "@/components/features/admin/table/table-cells"
import { useFacetedSearch } from "@/components/features/admin/table/use-faceted-search"
import { CompactLabel, PHONE_COMPACT_BUTTONS } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { WorkstreamPriority, WorkstreamType } from "@/generated/prisma/browser"
import type { Facet } from "@/lib/admin/facets"
import { DEFAULT_PAGE_SIZE } from "@/lib/admin/pagination"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import type { OpportunityId } from "@/lib/ids"
import { requireOption } from "@/lib/is-one-of"
import { WORKSTREAM_BOARD_ORDER } from "@/lib/missions/workstream-view"
import {
  WORKSTREAM_FIELD_LABELS as LABELS,
  WORKSTREAM_PRIORITY_LABELS,
  WORKSTREAM_STATUS_LABELS,
  WORKSTREAM_TYPE_LABELS,
} from "@/lib/missions/workstreams"
import type { WorkstreamDetail } from "@/server/queries/workstreams"
import { cn } from "@/lib/utils"

const VIEWS = ["table", "board"] as const
type View = (typeof VIEWS)[number]

const VIEW_LABELS: Record<View, string> = { table: "Table", board: "Board" }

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

function matchesTitle(row: WorkstreamDetail, search: string): boolean {
  return matchesSearch(normalizeForSearch(search.trim()), row.title)
}

interface Props {
  clientName: string
  // Sous-titre du détail : « via <ESN> » quand la mission passe par un intermédiaire.
  via: string | null
  opportunityId: OpportunityId
  workstreams: readonly WorkstreamDetail[]
}

export function WorkstreamsCard({ clientName, via, opportunityId, workstreams }: Props) {
  const [view, setView] = useState<View>("table")
  const [filterOpen, setFilterOpen] = useState(false)
  // undefined : formulaire fermé ; target null : création. Le détail ne se rouvre qu'après un
  // « Modifier » venu de lui (`fromDetail`), pas depuis le crayon de la table.
  const [form, setForm] = useState<
    { target: WorkstreamDetail | null; fromDetail: boolean } | undefined
  >(undefined)

  const openForm = useCallback((target: WorkstreamDetail | null, fromDetail = false) => {
    setForm({ target, fromDetail })
  }, [])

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
    (workstream: WorkstreamDetail, open: (row: WorkstreamDetail) => void) =>
      buildWorkstreamDetail(workstream, {
        clientName,
        via,
        rows: workstreams,
        onEdit: () => {
          openForm(workstream, true)
        },
        onOpen: (id) => {
          const linked = workstreams.find((row) => row.id === id)
          if (linked) open(linked)
        },
      }),
    [clientName, via, workstreams, openForm],
  )
  const { open: openDetail, dialog } = useRowDetail({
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
    <CardHeader className={cn("flex flex-col items-stretch gap-3", PHONE_COMPACT_BUTTONS)}>
      <div className="flex w-full flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-50 flex-1 flex-col gap-1">
          <CardTitle>Chantiers</CardTitle>
          <CardDescription>Le travail réel de la mission, découpé en chantiers.</CardDescription>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <TabsList aria-label="Vue des chantiers">
            {VIEWS.map((value) => (
              <TabsTrigger key={value} value={value}>
                {VIEW_LABELS[value]}
              </TabsTrigger>
            ))}
          </TabsList>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              openForm(null)
            }}
          >
            <Plus aria-hidden data-icon="inline-start" />
            <CompactLabel>Nouveau chantier</CompactLabel>
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher un chantier" />
        <FacetFilter
          groups={facetGroups}
          selected={facetSelections}
          onToggle={toggleFacet}
          onReset={resetFacets}
          open={filterOpen}
          onOpenChange={setFilterOpen}
        />
      </div>
    </CardHeader>
  )

  return (
    // Les triggers de l'en-tête pointent vers leurs panneaux : tous sont des descendants du même Tabs.
    <Tabs
      value={view}
      onValueChange={(next) => {
        setView(requireOption(VIEWS, next))
      }}
      className="gap-0"
    >
      <TabsContent value="table">
        <CardTable
          header={header}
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
          empty={
            workstreams.length === 0
              ? {
                  icon: ListTodo,
                  title: "Aucun chantier",
                  description:
                    "Aucun chantier pour cette mission. Créez-en un via le bouton ci-dessus.",
                }
              : {
                  icon: ListTodo,
                  title: "Aucun résultat ne correspond à ces filtres",
                  description: "Essayez une autre recherche ou modifiez les filtres actifs.",
                }
          }
        />
      </TabsContent>
      <TabsContent value="board">
        <Card>
          {header}
          <CardContent>
            <WorkstreamsBoard rows={filteredRows} onOpen={openDetail} />
          </CardContent>
        </Card>
      </TabsContent>
      {dialog}
      {form !== undefined ? (
        <WorkstreamFormDialog
          key={form.target?.id ?? "new"}
          clientName={clientName}
          opportunityId={opportunityId}
          workstream={form.target}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setForm(undefined)
          }}
          // Après la fermeture du formulaire : un dialog ne s'ouvre pas pendant que Radix libère le body.
          onSaved={(id) => {
            const saved = workstreams.find((row) => row.id === id)
            if (!saved || !form.fromDetail) return
            window.setTimeout(() => {
              openDetail(saved)
            }, 0)
          }}
        />
      ) : null}
    </Tabs>
  )
}
