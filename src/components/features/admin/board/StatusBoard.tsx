"use client"

import { useState, type ReactNode } from "react"

import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
  type KanbanCommitMeta,
} from "@/components/reui/kanban"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { statusMoveFrom } from "@/lib/admin/board-move"
import type { IconComponent } from "@/lib/icons"
import { LABEL_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"

interface StatusBoardColumn<S extends string, T> {
  readonly status: S
  readonly label: string
  readonly icon: IconComponent | null
  readonly items: readonly T[]
}

interface Props<S extends string, T extends { id: string }> {
  columns: readonly StatusBoardColumn<S, T>[]
  renderCard: (item: T) => ReactNode
  cardLabel: (item: T) => string
  onMove: (item: T, to: S) => void
  onOpen: (item: T) => void
  // Occupe la hauteur laissée par l'écran ; sinon le tableau suit son contenu, borné comme une table de liste.
  fillHeight?: true
}

interface DragState<S extends string> {
  id: string
  origin: S | undefined
}

type Preview<T> = Record<string, T[]>

const DRAG_INSTRUCTIONS =
  "Entrée ou Espace ouvre le détail, d'où le statut se modifie. À la souris ou au toucher, glisser la carte vers une autre colonne change son statut."

function getItemId(item: { id: string }): string {
  return item.id
}

function previewOf<S extends string, T>(columns: readonly StatusBoardColumn<S, T>[]): Preview<T> {
  // Clés dans l'ordre des colonnes : le Kanban lit les siennes par Object.keys.
  return Object.fromEntries(columns.map((column) => [column.status, [...column.items]]))
}

// Le parent renvoie les mêmes tableaux d'items tant que ses données ne changent pas : c'est ce qui décide du réalignement.
function sameItems<S extends string, T>(
  a: readonly StatusBoardColumn<S, T>[],
  b: readonly StatusBoardColumn<S, T>[],
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (column, index) => column.status === b[index]?.status && column.items === b[index].items,
    )
  )
}

function columnHolding<S extends string, T extends { id: string }>(
  columns: readonly StatusBoardColumn<S, T>[],
  preview: Preview<T>,
  id: string,
): S | undefined {
  return columns.find((column) => preview[column.status]?.some((item) => item.id === id))?.status
}

function BoardCard<T extends { id: string }>({
  item,
  label,
  onOpen,
  children,
}: {
  item: T
  label: string
  onOpen: (item: T) => void
  children: ReactNode
}) {
  return (
    <KanbanItem
      value={item.id}
      aria-label={label}
      className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      // Un appui qui ne parcourt pas 10px reste un clic : le capteur souris du Kanban n'active le glisser qu'au-delà.
      onClick={() => {
        onOpen(item)
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onOpen(item)
        }
      }}
    >
      <KanbanItemHandle>
        <Card size="sm">
          <CardContent className="flex flex-col gap-2.5 group-data-[size=sm]/card:px-2.5">
            {children}
          </CardContent>
        </Card>
      </KanbanItemHandle>
    </KanbanItem>
  )
}

export function StatusBoard<S extends string, T extends { id: string }>({
  columns,
  renderCard,
  cardLabel,
  onMove,
  onOpen,
  fillHeight,
}: Props<S, T>) {
  // L'aperçu direct du Kanban déplace la carte pendant le geste : il vit ici, le parent ne voit que le déplacement validé.
  const [syncedColumns, setSyncedColumns] = useState(columns)
  const [preview, setPreview] = useState(() => previewOf(columns))
  const [drag, setDrag] = useState<DragState<S> | null>(null)

  // Nouvelles données du parent : l'aperçu s'y réaligne pendant le rendu plutôt que par un effet qui peindrait d'abord l'état périmé.
  // Différé en plein glisser : la carte sauterait et le commit viserait un autre élément ; le réalignement suit la fin du geste.
  if (drag === null && !sameItems(columns, syncedColumns)) {
    setSyncedColumns(columns)
    setPreview(previewOf(columns))
  }

  const dropTarget = drag ? columnHolding(columns, preview, drag.id) : undefined
  const highlightedStatus = dropTarget !== drag?.origin ? dropTarget : undefined

  function clearDrag() {
    setDrag(null)
  }

  function handleCommit(_value: Preview<T>, meta: KanbanCommitMeta<T>) {
    const move = statusMoveFrom(
      meta,
      columns.map((column) => column.status),
    )
    if (move) onMove(move.item, move.status)
  }

  return (
    // Marge compensée : l'anneau de la colonne cible déborde de 3px, l'overflow le rognerait aux deux bords.
    // `relative` : un texte `sr-only` d'une carte, en position absolue, élargirait sinon toute la page.
    // `@container` : c'est la place laissée au tableau, menu ouvert ou replié, qui décide si ses colonnes tiennent.
    <div
      className={cn(
        "@container relative -mx-1 overflow-x-auto px-1 py-1",
        fillHeight && "min-h-0 flex-1",
      )}
    >
      <Kanban
        value={preview}
        onValueChange={setPreview}
        getItemValue={getItemId}
        onValueCommit={handleCommit}
        className={cn(fillHeight && "h-full")}
        onDragStart={(event) => {
          const id = String(event.active.id)
          setDrag({ id, origin: columnHolding(columns, preview, id) })
        }}
        onDragEnd={clearDrag}
        onDragCancel={clearDrag}
        restoreOnCancel
        accessibility={{ screenReaderInstructions: { draggable: DRAG_INSTRUCTIONS } }}
      >
        <KanbanBoard
          // Dès 60rem, les colonnes se partagent la place sans jamais déborder ; en dessous, une largeur lisible qui défile.
          className={cn(
            "auto-cols-[13.5rem] grid-flow-col gap-2 sm:grid-cols-none @min-[60rem]:auto-cols-[minmax(0,1fr)]",
            fillHeight ? "h-full" : "max-h-[calc(100svh-(--spacing(64)))]",
          )}
        >
          {columns.map(({ status, label, icon: Icon }) => {
            const items = preview[status] ?? []

            return (
              <KanbanColumn key={status} value={status} className="min-h-0 min-w-0">
                <Card
                  className={cn(
                    "min-h-0 flex-1",
                    status === highlightedStatus &&
                      "ring-2 ring-primary ring-offset-1 ring-offset-background",
                  )}
                >
                  <CardHeader className="flex flex-row items-center justify-between gap-1.5 px-2.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      {Icon ? <Icon aria-hidden className="size-4 shrink-0" /> : null}
                      <span className={cn(LABEL_CLASS, "truncate text-xs")}>{label}</span>
                    </span>
                    <Badge variant="outline">{items.length}</Badge>
                  </CardHeader>
                  {/* Les cartes défilent dans leur colonne, le py-1 gardant entier l'anneau de focus de la première et de la dernière. */}
                  <CardContent className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-1.5 py-1">
                    <KanbanColumnContent value={status} className="gap-2.5">
                      {items.map((item) => (
                        <BoardCard
                          key={item.id}
                          item={item}
                          label={cardLabel(item)}
                          onOpen={onOpen}
                        >
                          {renderCard(item)}
                        </BoardCard>
                      ))}
                    </KanbanColumnContent>
                  </CardContent>
                </Card>
              </KanbanColumn>
            )
          })}
        </KanbanBoard>
        <KanbanOverlay className="rounded-xl border-2 border-dashed bg-muted/10" />
      </Kanban>
    </div>
  )
}
