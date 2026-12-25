"use client"

import { useMemo, useState } from "react"
import { Columns3 } from "lucide-react"

import { BoardPeriodSelect } from "@/components/features/admin/board/BoardPeriodSelect"
import { BoardSkeleton } from "@/components/features/admin/board/BoardSkeleton"
import { useBoardPeriod } from "@/components/features/admin/board/use-board-period"
import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import {
  CardViews,
  cardViewsBody,
  CardViewsToolbar,
  type CardView,
} from "@/components/features/admin/detail/card-views"
import { CardTable } from "@/components/features/admin/detail/TableCard"
import {
  DEV_CARD_TYPE_FACET,
  devCardColumns,
  matchesDevCard,
} from "@/components/features/admin/dev/cards/dev-card-columns"
import { DevCardFormDialog } from "@/components/features/admin/dev/cards/DevCardFormDialog"
import { DevCardsBoard } from "@/components/features/admin/dev/cards/DevCardsBoard"
import { useDevCardDetail } from "@/components/features/admin/dev/cards/use-dev-card-detail"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import {
  filteredEmptyContent,
  type EmptyStateContent,
} from "@/components/features/admin/table/EmptyState"
import { useFacetedSearch } from "@/components/features/admin/table/use-faceted-search"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { DEFAULT_PAGE_SIZE } from "@/lib/admin/pagination"
import {
  DEV_CARD_STATUSES,
  devCardsByLatestUpdate,
  devCardsWithinPeriod,
} from "@/lib/dev/dev-cards"
import type { DevProjectId } from "@/lib/ids"
import type { DevCardRow } from "@/server/queries/dev-cards"
import type { DevProjectOption } from "@/server/queries/dev-projects"

const HEADING = { title: "Kanban", description: "Les cartes de ce projet." } as const

const EMPTY: EmptyStateContent = {
  icon: Columns3,
  title: "Aucune carte",
  description: "Un découpage de feature en pose une par sub-project.",
}

const FACETS = [DEV_CARD_TYPE_FACET]

interface Props {
  // Archivé, un projet n'est plus proposé au formulaire d'une carte.
  project: { readonly id: DevProjectId; readonly archived: boolean }
  cards: readonly DevCardRow[]
  projectOptions: readonly DevProjectOption[]
}

export function ProjectCardsCard({ project, cards, projectOptions }: Props) {
  const [view, setView] = useState<CardView>("board")
  const { now, period, setPeriod } = useBoardPeriod("30")
  const [creating, setCreating] = useState(false)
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
    rows: cards,
    matchesSearch: matchesDevCard,
    facets: FACETS,
    pageSize: DEFAULT_PAGE_SIZE,
  })
  const tableRows = useMemo(() => devCardsByLatestUpdate(filteredRows), [filteredRows])
  const boardCards = useMemo(
    () => devCardsWithinPeriod(filteredRows, period, now),
    [filteredRows, period, now],
  )
  // La fiche reste hors de l'adresse : seul le journal des cartes reçoit `?detail=`.
  const { openDetail, openEdit, dialogs } = useDevCardDetail({
    cards,
    projectOptions,
    inUrl: false,
  })
  const columns = useMemo(() => {
    const { card, type, priority, status, pullRequest } = devCardColumns({ onEdit: openEdit })
    return [card, type, priority, status, pullRequest]
  }, [openEdit])

  const header = (
    <CardHeading
      {...HEADING}
      action={
        project.archived ? null : (
          <CreateButton
            label="Nouvelle carte"
            variant="outline"
            size="sm"
            onClick={() => {
              setCreating(true)
            }}
          />
        )
      }
    >
      {cards.length === 0 ? null : (
        <CardViewsToolbar
          search={{ value: search, onChange: setSearch, placeholder: "Rechercher une carte" }}
          filters={{
            groups: facetGroups,
            selected: facetSelections,
            onToggle: toggleFacet,
            onReset: resetFacets,
          }}
          label="Vue des cartes"
          period={
            view === "board" ? <BoardPeriodSelect value={period} onChange={setPeriod} /> : null
          }
        />
      )}
    </CardHeading>
  )

  return (
    <CardViews view={view} onViewChange={setView}>
      <CardTable
        header={header}
        paginated={view === "table"}
        // Sans carte, l'état vide remplace les deux vues.
        {...(cards.length > 0 && {
          renderBody: cardViewsBody(
            <DevCardsBoard cards={boardCards} onOpen={openDetail} showProject={false} />,
          ),
        })}
        noun="carte"
        columns={columns}
        rows={tableRows}
        pagination={{
          page,
          onPageChange: setPage,
          rowsPerPage,
          onRowsPerPageChange: setRowsPerPage,
        }}
        getRowId={(card) => card.id}
        onRowClick={openDetail}
        rowLabel={(card) => card.title}
        empty={cards.length === 0 ? EMPTY : filteredEmptyContent(Columns3)}
      />
      {dialogs}
      {project.archived ? null : (
        <DevCardFormDialog
          card={null}
          projectOptions={projectOptions}
          defaultProjectId={project.id}
          open={creating}
          onOpenChange={setCreating}
        />
      )}
    </CardViews>
  )
}

export function ProjectCardsCardSkeleton() {
  return (
    <Card>
      <CardHeading {...HEADING} />
      {/* Le squelette du tableau prend la hauteur qu'on lui laisse. */}
      <CardContent className="flex h-80 flex-col">
        <BoardSkeleton
          columns={DEV_CARD_STATUSES.length}
          toolbar={<Skeleton className="h-8 w-full max-w-80" />}
        />
      </CardContent>
    </Card>
  )
}
