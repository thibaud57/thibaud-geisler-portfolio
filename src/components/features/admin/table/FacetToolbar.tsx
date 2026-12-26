"use client"

import { useState, type ComponentProps } from "react"

import { FacetFilter } from "@/components/features/admin/table/FacetFilter"
import { ListToolbar } from "@/components/features/admin/table/ListToolbar"

interface Props extends Pick<ComponentProps<typeof ListToolbar>, "search" | "end"> {
  filters: Omit<ComponentProps<typeof FacetFilter>, "open" | "onOpenChange">
}

/** La barre d'une liste à recherche et filtres, sans choix de colonnes. */
export function FacetToolbar({ search, filters, end }: Props) {
  const [filterOpen, setFilterOpen] = useState(false)

  return (
    <ListToolbar
      search={search}
      filters={<FacetFilter {...filters} open={filterOpen} onOpenChange={setFilterOpen} />}
      end={end}
    />
  )
}
