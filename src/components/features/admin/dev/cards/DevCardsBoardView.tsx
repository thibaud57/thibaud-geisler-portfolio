"use client"

import { useMemo } from "react"

import { BoardPeriodSelect } from "@/components/features/admin/board/BoardPeriodSelect"
import { useBoardPeriod } from "@/components/features/admin/board/use-board-period"
import {
  DEV_CARDS_EMPTY,
  DEV_CARD_TYPE_FACET,
  matchesDevCard,
} from "@/components/features/admin/dev/cards/dev-card-columns"
import { DevCardsBoard } from "@/components/features/admin/dev/cards/DevCardsBoard"
import { useDevCardDetail } from "@/components/features/admin/dev/cards/use-dev-card-detail"
import { projectFacet } from "@/components/features/admin/dev/project-grouping"
import { EmptyState } from "@/components/features/admin/table/EmptyState"
import { FacetToolbar } from "@/components/features/admin/table/FacetToolbar"
import { useFacetedSearch } from "@/components/features/admin/table/use-faceted-search"
import { DEFAULT_PAGE_SIZE } from "@/lib/admin/pagination"
import { devCardsWithinPeriod } from "@/lib/dev/dev-cards"
import type { DevCardRow } from "@/server/queries/dev-cards"
import type { DevProjectOption } from "@/server/queries/dev-projects"

interface Props {
  cards: readonly DevCardRow[]
  projectOptions: readonly DevProjectOption[]
}

export function DevCardsBoardView({ cards, projectOptions }: Props) {
  const { now, period, setPeriod } = useBoardPeriod("30")
  const facets = useMemo(() => [projectFacet(cards), DEV_CARD_TYPE_FACET], [cards])
  const {
    search,
    setSearch,
    facetSelections,
    filteredRows,
    facetGroups,
    toggleFacet,
    resetFacets,
  } = useFacetedSearch({
    rows: cards,
    matchesSearch: matchesDevCard,
    facets,
    pageSize: DEFAULT_PAGE_SIZE,
  })
  const shownCards = useMemo(
    () => devCardsWithinPeriod(filteredRows, period, now),
    [filteredRows, period, now],
  )
  const { openDetail, dialogs } = useDevCardDetail({ cards, projectOptions, inUrl: false })

  return (
    <>
      {cards.length === 0 ? (
        <EmptyState {...DEV_CARDS_EMPTY} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <FacetToolbar
            search={{ value: search, onChange: setSearch, placeholder: "Rechercher une carte" }}
            filters={{
              groups: facetGroups,
              selected: facetSelections,
              onToggle: toggleFacet,
              onReset: resetFacets,
            }}
            end={<BoardPeriodSelect value={period} onChange={setPeriod} />}
          />

          <DevCardsBoard cards={shownCards} onOpen={openDetail} showProject fillHeight />
        </div>
      )}
      {/* Hors de la branche : la dernière carte supprimée ailleurs ne doit pas emporter le formulaire ouvert. */}
      {dialogs}
    </>
  )
}
