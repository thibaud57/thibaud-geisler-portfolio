"use client"

import { useMemo, useState } from "react"

import {
  DEV_CARDS_EMPTY,
  DEV_CARD_TYPE_FACET,
  devCardSearchText,
} from "@/components/features/admin/dev/cards/dev-card-columns"
import { DevCardsBoard } from "@/components/features/admin/dev/cards/DevCardsBoard"
import { useDevCardDetail } from "@/components/features/admin/dev/cards/use-dev-card-detail"
import { projectFacet } from "@/components/features/admin/dev/project-grouping"
import type { SingleSelectOption } from "@/components/features/admin/form/SingleSelectCombobox"
import { EmptyState } from "@/components/features/admin/table/EmptyState"
import { FacetFilter } from "@/components/features/admin/table/FacetFilter"
import { ListToolbar } from "@/components/features/admin/table/ListToolbar"
import { PeriodSelect } from "@/components/features/admin/table/PeriodSelect"
import { useFacetedSearch } from "@/components/features/admin/table/use-faceted-search"
import {
  BOARD_PERIOD_LABELS,
  BOARD_PERIOD_VALUES,
  type BoardPeriod,
} from "@/lib/admin/board-period"
import { DEFAULT_PAGE_SIZE } from "@/lib/admin/pagination"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { devCardsWithinPeriod } from "@/lib/dev/dev-cards"
import type { DevCardRow } from "@/server/queries/dev-cards"

function matchesCard(card: DevCardRow, search: string): boolean {
  return matchesSearch(normalizeForSearch(search.trim()), devCardSearchText(card))
}

interface Props {
  cards: readonly DevCardRow[]
  projectOptions: readonly SingleSelectOption[]
}

export function DevCardsBoardView({ cards, projectOptions }: Props) {
  // Instant figé au montage : le filtre Période reste stable pendant la consultation.
  const [now] = useState(() => new Date())
  const [period, setPeriod] = useState<BoardPeriod>("30")
  const [filterOpen, setFilterOpen] = useState(false)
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
    matchesSearch: matchesCard,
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
          <ListToolbar
            search={{ value: search, onChange: setSearch, placeholder: "Rechercher une carte" }}
            filters={
              <FacetFilter
                groups={facetGroups}
                selected={facetSelections}
                onToggle={toggleFacet}
                onReset={resetFacets}
                open={filterOpen}
                onOpenChange={setFilterOpen}
              />
            }
            end={
              <PeriodSelect
                value={period}
                onChange={setPeriod}
                values={BOARD_PERIOD_VALUES}
                labels={BOARD_PERIOD_LABELS}
              />
            }
          />

          <DevCardsBoard cards={shownCards} onOpen={openDetail} showProject fillHeight />
        </div>
      )}
      {/* Hors de la branche : la dernière carte supprimée ailleurs ne doit pas emporter le formulaire ouvert. */}
      {dialogs}
    </>
  )
}
