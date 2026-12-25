"use client"

import type { ComponentProps, ReactNode } from "react"

import { FacetToolbar } from "@/components/features/admin/table/FacetToolbar"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useIsMobile } from "@/hooks/use-mobile"
import { requireOption } from "@/lib/is-one-of"

// Les vues Table et Board d'une card, sa barre d'outils comprise.

const VIEWS = ["table", "board"] as const
export type CardView = (typeof VIEWS)[number]

const VIEW_LABELS: Record<CardView, string> = { table: "Table", board: "Board" }

interface CardViewsProps {
  view: CardView
  onViewChange: (view: CardView) => void
  children: ReactNode
}

// Les triggers de l'en-tête pointent vers leurs panneaux : tous sont des descendants du même Tabs.
export function CardViews({ view, onViewChange, children }: CardViewsProps) {
  return (
    <Tabs
      value={view}
      onValueChange={(next) => {
        onViewChange(requireOption(VIEWS, next))
      }}
      className="gap-0"
    >
      {children}
    </Tabs>
  )
}

/** Le `renderBody` d'une `CardTable` à deux vues. */
export const cardViewsBody = (board: ReactNode) =>
  function CardViewsBody(table: ReactNode) {
    return (
      <>
        <TabsContent value="table">{table}</TabsContent>
        <TabsContent value="board" className="px-4">
          {board}
        </TabsContent>
      </>
    )
  }

interface ToolbarProps extends Pick<ComponentProps<typeof FacetToolbar>, "search" | "filters"> {
  // Le nom de la bascule.
  label: string
  // À gauche de la bascule. Au téléphone elle passe sous la barre, qui n'a plus de place avec les deux.
  period?: ReactNode
}

export function CardViewsToolbar({ search, filters, label, period }: ToolbarProps) {
  const isMobile = useIsMobile()
  const switcher = (
    <TabsList aria-label={label}>
      {VIEWS.map((view) => (
        <TabsTrigger key={view} value={view}>
          {VIEW_LABELS[view]}
        </TabsTrigger>
      ))}
    </TabsList>
  )

  return (
    <div className="flex flex-col gap-2">
      <FacetToolbar
        search={search}
        filters={filters}
        // Une structure fixe : la période qui va et vient ne doit pas remonter la bascule, qui perdrait le focus.
        end={
          <div className="flex items-center gap-2">
            {isMobile ? null : period}
            {switcher}
          </div>
        }
      />
      {period && isMobile ? <div className="flex justify-end">{period}</div> : null}
    </div>
  )
}
