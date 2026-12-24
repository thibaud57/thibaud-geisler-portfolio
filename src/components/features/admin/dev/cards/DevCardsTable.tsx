"use client"

import { useMemo } from "react"

import {
  DEV_CARDS_EMPTY,
  DEV_CARD_PRIORITY_FACET,
  DEV_CARD_RUN_FACET,
  DEV_CARD_STATUS_FACET,
  DEV_CARD_TYPE_FACET,
  devCardColumns,
} from "@/components/features/admin/dev/cards/dev-card-columns"
import { useDevCardDetail } from "@/components/features/admin/dev/cards/use-dev-card-detail"
import { projectFacet } from "@/components/features/admin/dev/project-grouping"
import type { SingleSelectOption } from "@/components/features/admin/form/SingleSelectCombobox"
import { DataTable } from "@/components/features/admin/table/DataTable"
import type { DevCardRow } from "@/server/queries/dev-cards"

interface Props {
  cards: readonly DevCardRow[]
  projectOptions: readonly SingleSelectOption[]
}

export function DevCardsTable({ cards, projectOptions }: Props) {
  const { openDetail, openEdit, dialogs } = useDevCardDetail({ cards, projectOptions })

  // La lecture rend les cartes dans l'ordre du board (priorité d'abord).
  const rows = useMemo(
    () => cards.toSorted((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()),
    [cards],
  )
  const columns = useMemo(() => {
    const { card, project, type, priority, status, pullRequest, updatedAt, notes, actions } =
      devCardColumns({
        onEdit: openEdit,
      })
    return [card, project, type, priority, status, pullRequest, updatedAt, notes, actions]
  }, [openEdit])
  const facets = useMemo(
    () => [
      projectFacet(cards),
      DEV_CARD_TYPE_FACET,
      DEV_CARD_PRIORITY_FACET,
      DEV_CARD_STATUS_FACET,
      DEV_CARD_RUN_FACET,
    ],
    [cards],
  )

  return (
    <>
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(card) => card.id}
        searchPlaceholder="Rechercher une carte"
        noun="carte"
        onRowClick={openDetail}
        rowLabel={(card) => card.title}
        facets={facets}
        empty={DEV_CARDS_EMPTY}
      />
      {dialogs}
    </>
  )
}
