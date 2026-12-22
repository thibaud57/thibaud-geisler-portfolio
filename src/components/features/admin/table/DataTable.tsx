"use client"

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type CSSProperties,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from "react"
import { ArrowDown, ArrowUp, ChevronsUpDown, Columns3 } from "lucide-react"
import { toast } from "sonner"

import { ORDER_COLUMN_WIDTH } from "@/lib/admin/table-widths"
import {
  clickableRowProps,
  ROW_ACTIONS_ATTRIBUTE,
} from "@/components/features/admin/table/clickable-row"
import { EmptyState, type EmptyStateContent } from "@/components/features/admin/table/EmptyState"
import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { FacetFilter } from "@/components/features/admin/table/FacetFilter"
import { GroupRow } from "@/components/features/admin/table/GroupRow"
import { ListToolbar } from "@/components/features/admin/table/ListToolbar"
import { OptionsPopover } from "@/components/features/admin/table/OptionsPopover"
import { PaginationFooter } from "@/components/features/admin/table/PaginationFooter"
import { arrangeSections, type Sections } from "@/components/features/admin/table/sections"
import { TotalsFooter } from "@/components/features/admin/table/TotalsFooter"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useFacetedSearch } from "@/components/features/admin/table/use-faceted-search"
import { useClientWidth } from "@/hooks/use-client-width"
import type { Facet } from "@/lib/admin/facets"
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/lib/admin/pagination"
import type { ReorderResult } from "@/lib/admin/reorder-state"
import { normalizeForSearch } from "@/lib/admin/search"
import { computeReorderedIds, sameIdSet } from "@/lib/reorder"
import { toggled } from "@/lib/toggled"
import { cn } from "@/lib/utils"

const UNGROUPED_KEY = "__all__"
type GroupKey<K extends string> = K | typeof UNGROUPED_KEY

// Construit une fois au chargement du module : la collation FR sert tous les tris de toutes les
// instances de DataTable, sans reconstruction par rendu ni par paire comparée. Le classement par
// points de code de `<`/`>` mettrait les mots accentués après Z ("Épreuve" après "Zèbre").
const FR_COLLATOR = new Intl.Collator("fr")

// Fond opaque des cellules collées, survol compris (celui du registry est transparent). Classes écrites
// en entier : Tailwind ne lit pas une classe composée.
const ROW_CELL_BG =
  "[--cell-bg:var(--card)] hover:[--cell-bg:color-mix(in_oklab,var(--muted)_50%,var(--card))] has-aria-expanded:[--cell-bg:color-mix(in_oklab,var(--muted)_50%,var(--card))] data-drag-over:bg-muted data-drag-over:[--cell-bg:var(--muted)]"
// Dès `sm` : au téléphone, elles mangeraient la largeur qui défile.
const STICKY_BODY_CELL = "bg-(--cell-bg) sm:sticky sm:z-10"
// Un seul conteneur sur les deux axes, sinon les cellules collées décrochent. `isolate` garde leurs z-index dans le
// tableau : sans lui, l'en-tête collé (z-30) passe devant la fenêtre flottante (z-20) et masque ses boutons.
const SCROLL_AREA = "isolate max-h-[calc(100svh-(--spacing(64)))] overflow-auto"
const STICKY_START = "sm:left-(--sticky-left)"
const STICKY_END = "sm:right-0"
// Ombre : la bordure d'une cellule collée ne suit pas en `border-collapse`.
const STICKY_HEAD_CELL = "sticky top-0 z-20 bg-card shadow-[inset_0_-1px_0_var(--border)]"
const STICKY_HEAD_END = "sm:right-0 sm:z-30"

// Une colonne est triable ou cherchable par la seule présence de son accesseur : sans flag à
// tenir en phase, une colonne déclarée triable sans comparateur est impossible à écrire.
export interface Column<T> {
  key: string
  header: string
  // Pixels sur le <th> (table-fixed : seule la première ligne dimensionne), jamais un pourcentage, qui
  // s'écrase à 0 quand les voisines saturent. Minimum quand la table tient : le surplus va au prorata.
  width: number
  // Première colonne par défaut ; collée à gauche avec celles qui la précèdent.
  identity?: boolean
  align?: "right"
  className?: string
  cell: (row: T) => ReactNode
  sortValue?: (row: T) => string | number
  searchValue?: (row: T) => string
  hideable?: boolean
  defaultVisible?: boolean
  rowActions?: boolean
}

export interface GroupBy<T, K extends string = string> {
  key: (row: T) => K
  order: readonly K[]
  label: (key: K) => ReactNode
}

type ReorderFailureMessage = Extract<ReorderResult, { ok: false }>["message"]

const REORDER_FAILURE_TOASTS: Record<ReorderFailureMessage, string> = {
  stale_order: "La liste a changé entre-temps. Rechargez la page.",
  invalid_order: "Le nouvel ordre n'a pas pu être enregistré.",
  unknown_error: "Le nouvel ordre n'a pas pu être enregistré.",
}

type SortDirection = "asc" | "desc"
type SortState = { key: string; direction: SortDirection } | null
type RenderItem<T> =
  { type: "row"; row: T } | { type: "group"; key: string; label: ReactNode; meta: ReactNode }

// Les groupes d'affichage excluent l'ordre éditable, qui porte ses propres groupes.
type GroupingProps<T, K extends string> =
  | {
      sections?: never
      footer?: never
      // Omis : pas de colonne #, pas de groupement ni de drag-and-drop ; l'ordre d'affichage est celui des lignes reçues.
      orderValue?: (row: T) => number
      groupBy?: GroupBy<T, K>
    }
  | {
      sections?: Sections<T>
      // Une cellule par `Column.key`, calculée sur toute la liste filtrée.
      footer?: (filteredRows: readonly T[]) => Partial<Record<string, ReactNode>>
      orderValue?: never
      groupBy?: never
    }

interface BaseProps<T, K extends string, FacetKey extends string> {
  rows: readonly T[]
  columns: readonly Column<T>[]
  getRowId: (row: T) => string
  empty: EmptyStateContent
  searchPlaceholder: string
  noun: string
  // Restreint aux options du sélecteur : une autre valeur laisserait son libellé vide.
  pageSize?: (typeof PAGE_SIZE_OPTIONS)[number]
  facets?: readonly Facet<T, FacetKey>[]
  lockedFacets?: readonly FacetKey[]
  defaultFacetSelections?: Record<string, readonly string[]>
  // Avec `groupBy` : l'ordre se réécrit par groupe. Sans : une liste unique, donc pas de clé de groupe.
  onReorder?: (groupKey: K, orderedRowIds: readonly string[]) => Promise<ReorderResult>
  onReorderAll?: (orderedRowIds: readonly string[]) => Promise<ReorderResult>
  onRowClick?: (row: T) => void
  // DataTable ignore la sémantique des colonnes : l'écran fournit le nom qui identifie la ligne
  // (titre de projet, nom de tag, nom d'entreprise) pour que le tabIndex ajouté par onRowClick
  // porte une annonce lecteur d'écran, pas un arrêt muet.
  rowLabel?: (row: T) => string
  // Libellé entier de la ligne ; `undefined` garde celui de `rowLabel`.
  rowAriaLabel?: (row: T) => string | undefined
}

type Props<T, K extends string, FacetKey extends string> = BaseProps<T, K, FacetKey> &
  GroupingProps<T, K>

export function DataTable<T, K extends string = string, FacetKey extends string = string>({
  rows,
  columns,
  getRowId,
  orderValue,
  empty,
  searchPlaceholder,
  noun,
  pageSize = DEFAULT_PAGE_SIZE,
  groupBy,
  sections,
  footer,
  facets: allFacets,
  lockedFacets,
  defaultFacetSelections,
  onReorder,
  onReorderAll,
  onRowClick,
  rowLabel,
  rowAriaLabel,
}: Props<T, K, FacetKey>) {
  const hasOrderColumn = orderValue !== undefined
  const colSpanOffset = hasOrderColumn ? 1 : 0

  const [sort, setSort] = useState<SortState>(null)
  const [filterOpen, setFilterOpen] = useState(false)
  const [orderOverrides, setOrderOverrides] = useState<Record<string, string[]>>({})
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [draggedGroupKey, setDraggedGroupKey] = useState<GroupKey<K> | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [, startReorderTransition] = useTransition()
  // Ref et non state : un clic parasite après un drop (Firefox notamment) ne doit pas déclencher
  // onRowClick sans provoquer de re-render à chaque glisser-déposer.
  const justDraggedRef = useRef(false)
  const dragFromHandleRef = useRef(false)

  const hideableColumns = useMemo(() => columns.filter((column) => column.hideable), [columns])
  const defaultHiddenColumnKeys = useMemo(
    () =>
      hideableColumns
        .filter((column) => column.defaultVisible === false)
        .map((column) => column.key),
    [hideableColumns],
  )
  const [hiddenColumnKeys, setHiddenColumnKeys] = useState<ReadonlySet<string>>(
    () => new Set(defaultHiddenColumnKeys),
  )
  const [columnsOpen, setColumnsOpen] = useState(false)

  const visibleColumns = useMemo(
    () => columns.filter((column) => !hiddenColumnKeys.has(column.key)),
    [columns, hiddenColumnKeys],
  )
  const isDefaultColumnState = sameIdSet([...hiddenColumnKeys], defaultHiddenColumnKeys)
  const orderWidth = hasOrderColumn ? ORDER_COLUMN_WIDTH : 0
  const tableMinWidth = visibleColumns.reduce((total, column) => total + column.width, orderWidth)
  const identityIndex = Math.max(
    0,
    visibleColumns.findIndex((column) => column.identity),
  )
  const isPinnedStart = (index: number) => index <= identityIndex

  const [scrollAreaRef, scrollAreaWidth] = useClientWidth()
  const fixedWidth = visibleColumns
    .filter((column) => column.rowActions)
    .reduce((total, column) => total + column.width, orderWidth)
  const scale =
    scrollAreaWidth > tableMinWidth && tableMinWidth > fixedWidth
      ? (scrollAreaWidth - fixedWidth) / (tableMinWidth - fixedWidth)
      : 1
  const widthOf = (column: Column<T>) =>
    column.rowActions ? column.width : Math.floor(column.width * scale)

  function stickyStyle(index: number): CSSProperties | undefined {
    if (!isPinnedStart(index)) return undefined
    const left = visibleColumns
      .slice(0, index)
      .reduce((total, column) => total + widthOf(column), orderWidth)
    return { "--sticky-left": `${left}px` } as CSSProperties
  }

  function columnStyle(column: Column<T>, index: number): CSSProperties {
    return { width: widthOf(column), ...stickyStyle(index) }
  }

  const facets = useMemo(
    () =>
      lockedFacets?.length
        ? allFacets?.filter((facet) => !lockedFacets.includes(facet.key))
        : allFacets,
    [allFacets, lockedFacets],
  )

  const matchesColumnSearch = useCallback(
    (row: T, rawSearch: string) => {
      const query = normalizeForSearch(rawSearch.trim())
      if (!query) return true
      return visibleColumns.some((column) => {
        const value = column.searchValue?.(row)
        return value !== undefined && normalizeForSearch(value).includes(query)
      })
    },
    [visibleColumns],
  )

  const {
    search,
    setSearch,
    setPage,
    rowsPerPage,
    setRowsPerPage,
    facetSelections,
    activeFacetCount,
    filteredRows: facetFilteredRows,
    facetGroups,
    toggleFacet: toggleFacetValue,
    resetFacets,
    resetSearchAndFacets,
    paginate: paginateRows,
  } = useFacetedSearch<T, FacetKey>({
    rows,
    matchesSearch: matchesColumnSearch,
    facets,
    defaultFacetSelections,
    pageSize,
  })

  const isOrderView = !sort && search.trim() === "" && activeFacetCount === 0

  const effectiveGroupKey = useCallback(
    (row: T): GroupKey<K> => (groupBy ? groupBy.key(row) : UNGROUPED_KEY),
    [groupBy],
  )

  const reorderRow = groupBy
    ? onReorder && ((row: T, ids: readonly string[]) => onReorder(groupBy.key(row), ids))
    : onReorderAll && ((_row: T, ids: readonly string[]) => onReorderAll(ids))

  const groupedView = useMemo(() => {
    if (!isOrderView || !orderValue) return null
    const byId = new Map(facetFilteredRows.map((row) => [getRowId(row), row]))
    const groupKeys: readonly GroupKey<K>[] = groupBy ? groupBy.order : [UNGROUPED_KEY]
    const idsPerGroup = groupKeys.map((key) => {
      const idsInGroup = facetFilteredRows
        .filter((row) => effectiveGroupKey(row) === key)
        .sort((a, b) => orderValue(a) - orderValue(b))
        .map(getRowId)
      const override = orderOverrides[key]
      return [key, override && sameIdSet(override, idsInGroup) ? override : idsInGroup] as const
    })
    const idsByGroup: Readonly<Record<string, readonly string[]>> = Object.fromEntries(idsPerGroup)
    const positionById = new Map(
      idsPerGroup.flatMap(([, ids]) => ids.map((id, index) => [id, index + 1] as const)),
    )
    const groupedRows = idsPerGroup.flatMap(([, ids]) =>
      ids.flatMap((id) => {
        const row = byId.get(id)
        return row ? [row] : []
      }),
    )

    // Filet pour une ligne dont la clé de groupe n'appartient pas à groupBy.order : sans lui,
    // une catégorie oubliée dans l'ordre configuré ferait disparaître silencieusement ses tags.
    const knownIds = new Set(Object.values(idsByGroup).flat())
    const leftover = facetFilteredRows
      .filter((row) => !knownIds.has(getRowId(row)))
      .sort((a, b) => orderValue(a) - orderValue(b))

    return { flatRows: [...groupedRows, ...leftover], idsByGroup, positionById }
  }, [
    isOrderView,
    facetFilteredRows,
    groupBy,
    orderValue,
    getRowId,
    orderOverrides,
    effectiveGroupKey,
  ])

  const orderedRows = useMemo(() => {
    if (isOrderView) return groupedView?.flatRows ?? facetFilteredRows
    if (!sort) return facetFilteredRows
    // visibleColumns et non columns : un tri sur une colonne masquée entre-temps (ex. Réinitialiser
    // qui la re-masque) doit retomber sur l'ordre d'affichage plutôt que trier par une valeur invisible.
    const column = visibleColumns.find((candidate) => candidate.key === sort.key)
    if (!column?.sortValue) return facetFilteredRows
    const { sortValue } = column
    const direction = sort.direction === "asc" ? 1 : -1
    return [...facetFilteredRows].sort((a, b) => {
      const valueA = sortValue(a)
      const valueB = sortValue(b)
      if (typeof valueA === "string" && typeof valueB === "string") {
        return FR_COLLATOR.compare(valueA, valueB) * direction
      }
      if (valueA < valueB) return -1 * direction
      if (valueA > valueB) return direction
      return 0
    })
  }, [isOrderView, groupedView, sort, facetFilteredRows, visibleColumns])

  const sectioned = useMemo(
    () => (sections ? arrangeSections(orderedRows, sections) : null),
    [sections, orderedRows],
  )

  const {
    currentPage,
    pageCount,
    pageItems: paginatedRows,
  } = paginateRows(sectioned?.rows ?? orderedRows)

  const renderItems = useMemo((): RenderItem<T>[] => {
    // L'en-tête se répète sur chaque page où son groupe a des lignes.
    function withGroupRows<G extends string>(
      keyOf: (row: T) => G,
      headerOf: (key: G) => { label: ReactNode; meta: ReactNode },
    ) {
      return paginatedRows.flatMap((row, index): RenderItem<T>[] => {
        const key = keyOf(row)
        const previous = paginatedRows[index - 1]
        if (previous !== undefined && keyOf(previous) === key) return [{ type: "row", row }]
        return [
          { type: "group", key, ...headerOf(key) },
          { type: "row", row },
        ]
      })
    }

    if (sections) {
      return withGroupRows(sections.key, (key) => ({
        label: sections.label(key),
        meta: sectioned?.metaByKey.get(key),
      }))
    }
    if (!isOrderView || !groupBy || !hasOrderColumn) {
      return paginatedRows.map((row) => ({ type: "row", row }))
    }
    return withGroupRows(groupBy.key, (key) => ({
      label: groupBy.label(key),
      meta: rows.filter((candidate) => groupBy.key(candidate) === key).length,
    }))
  }, [sections, sectioned, isOrderView, groupBy, hasOrderColumn, paginatedRows, rows])

  function handleSort(key: string) {
    setSort((current) => {
      if (current?.key !== key) return { key, direction: "asc" }
      if (current.direction === "asc") return { key, direction: "desc" }
      return null
    })
    setPage(1)
  }

  function toggleColumn(key: string) {
    const isHiding = !hiddenColumnKeys.has(key)
    setHiddenColumnKeys((prev) => toggled(prev, key))
    // Hors updater (StrictMode le rejoue) : une colonne masquée ne peut pas rester triée.
    if (isHiding) setSort((current) => (current?.key === key ? null : current))
  }

  function resetColumns() {
    setHiddenColumnKeys(new Set(defaultHiddenColumnKeys))
    if (sort && defaultHiddenColumnKeys.includes(sort.key)) setSort(null)
  }

  function handleDragEnd() {
    setDraggedId(null)
    setDraggedGroupKey(null)
    setDragOverId(null)
    // Différé : un clic parasite consécutif au drop arrive dans la même passe d'événements que
    // dragend, avant ce timeout ; un clic normal ultérieur arrive après.
    window.setTimeout(() => {
      justDraggedRef.current = false
    }, 0)
  }

  function handleDrop(event: DragEvent<HTMLTableRowElement>, row: T) {
    event.preventDefault()
    const targetGroupKey = effectiveGroupKey(row)
    const targetId = getRowId(row)
    if (!draggedId || !reorderRow || draggedGroupKey !== targetGroupKey) {
      handleDragEnd()
      return
    }

    const currentIds = groupedView?.idsByGroup[targetGroupKey] ?? []
    const nextIds = computeReorderedIds(currentIds, draggedId, targetId)
    const previousOverride = orderOverrides[targetGroupKey]
    setOrderOverrides((prev) => ({ ...prev, [targetGroupKey]: nextIds }))
    handleDragEnd()

    startReorderTransition(async () => {
      let ok = false
      // finally : une action qui lève (session expirée) doit aussi rendre l'ordre réel à l'écran.
      try {
        const result = await reorderRow(row, nextIds)
        ok = result.ok
        if (!result.ok) {
          toast.error(REORDER_FAILURE_TOASTS[result.message])
        }
      } finally {
        if (!ok) {
          setOrderOverrides((prev) => {
            if (previousOverride) return { ...prev, [targetGroupKey]: previousOverride }
            const { [targetGroupKey]: _removed, ...rest } = prev
            return rest
          })
        }
      }
    })
  }

  function renderHeaderCell(column: Column<T>, index: number) {
    const alignRight = column.align === "right"
    const isFirst = index === 0
    const isLast = index === visibleColumns.length - 1
    const label = <span className="line-clamp-2">{column.header}</span>
    return (
      <TableHead
        key={column.key}
        aria-sort={
          !column.sortValue
            ? undefined
            : sort?.key === column.key
              ? sort.direction === "asc"
                ? "ascending"
                : "descending"
              : "none"
        }
        style={columnStyle(column, index)}
        className={cn(
          "whitespace-normal",
          STICKY_HEAD_CELL,
          alignRight && "text-right",
          // Sans colonne # (hasOrderColumn faux), la première colonne visible porte elle-même le 16px de bord de Card.
          isFirst && !hasOrderColumn && "pl-4",
          isPinnedStart(index) && ["sm:z-30", STICKY_START],
          isLast && "pr-4",
          column.rowActions && STICKY_HEAD_END,
        )}
      >
        {column.rowActions ? (
          <span className="sr-only">{column.header}</span>
        ) : column.sortValue ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(
              "h-auto min-h-7 py-1 whitespace-normal",
              alignRight ? "-mr-2.5 text-right" : "-ml-2.5 text-left",
            )}
            onClick={() => {
              handleSort(column.key)
            }}
          >
            {label}
            {sort?.key === column.key ? (
              sort.direction === "asc" ? (
                <ArrowUp aria-hidden data-icon="inline-end" />
              ) : (
                <ArrowDown aria-hidden data-icon="inline-end" />
              )
            ) : (
              <ChevronsUpDown
                aria-hidden
                data-icon="inline-end"
                className="text-muted-foreground"
              />
            )}
          </Button>
        ) : (
          label
        )}
      </TableHead>
    )
  }

  function buildDragRowProps(
    row: T,
    rowId: string,
    draggable: boolean,
  ): Pick<
    ComponentProps<typeof TableRow>,
    "draggable" | "onPointerDown" | "onDragStart" | "onDragOver" | "onDragEnd" | "onDrop"
  > {
    if (!draggable) return {}
    return {
      draggable: true,
      // Seule la cellule « # » démarre un glisser : le reste de la ligne garde son clic.
      onPointerDown: (event) => {
        dragFromHandleRef.current =
          event.target instanceof Element && event.target.closest("[data-drag-handle]") !== null
      },
      onDragStart: (event) => {
        if (!dragFromHandleRef.current) {
          event.preventDefault()
          return
        }
        setDraggedId(rowId)
        setDraggedGroupKey(effectiveGroupKey(row))
        justDraggedRef.current = true
      },
      onDragOver: (event) => {
        if (draggedGroupKey !== effectiveGroupKey(row)) return
        event.preventDefault()
        setDragOverId(rowId)
      },
      onDragEnd: handleDragEnd,
      onDrop: (event) => {
        handleDrop(event, row)
      },
    }
  }

  // Un clic parasite après un drop (Firefox notamment) ne doit pas ouvrir le détail.
  function buildClickRowProps(row: T) {
    const props = clickableRowProps(row, { onRowClick, rowLabel, rowAriaLabel })
    const { onClick } = props
    if (!onClick) return props
    return {
      ...props,
      onClick: (event: MouseEvent<HTMLTableRowElement>) => {
        if (justDraggedRef.current) return
        onClick(event)
      },
    }
  }

  // Partagée avec le pied de totaux : même alignement, même bord et même collage que le corps.
  function cellClassName(column: Column<T>, index: number) {
    return cn(
      column.align === "right" && "text-right",
      index === 0 && !hasOrderColumn && "pl-4",
      isPinnedStart(index) && [STICKY_BODY_CELL, STICKY_START],
      index === visibleColumns.length - 1 && "pr-4",
      column.rowActions && [STICKY_BODY_CELL, STICKY_END],
      column.className,
    )
  }

  function renderDataRow(row: T) {
    const rowId = getRowId(row)
    const draggable = isOrderView && hasOrderColumn && !!reorderRow
    const isValidDropTarget = draggable && draggedGroupKey === effectiveGroupKey(row)
    return (
      <TableRow
        key={rowId}
        {...buildDragRowProps(row, rowId, draggable)}
        {...buildClickRowProps(row)}
        data-drag-over={isValidDropTarget && dragOverId === rowId ? "" : undefined}
        className={cn(
          ROW_CELL_BG,
          onRowClick && "cursor-pointer",
          // Contour de focus en retrait : la table défile dans un conteneur qui rognerait un contour extérieur.
          onRowClick && "focus-visible:outline-2 focus-visible:-outline-offset-2",
        )}
      >
        {orderValue ? (
          <TableCell
            data-drag-handle={draggable ? "" : undefined}
            className={cn(
              "pr-1 pl-4 font-mono text-muted-foreground sm:left-0",
              STICKY_BODY_CELL,
              draggable && "cursor-grab",
            )}
          >
            {/* positionById recontiguïse 1..N sur les lignes reçues, correct seulement si elles couvrent
                tout l'ordre : sur un sous-ensemble filtré (vue Client/Perso), la valeur d'ordre réelle
                doit s'afficher telle quelle. */}
            {reorderRow
              ? (groupedView?.positionById.get(rowId) ?? orderValue(row))
              : orderValue(row)}
          </TableCell>
        ) : null}
        {visibleColumns.map((column, index) => (
          <TableCell
            key={column.key}
            {...{ [ROW_ACTIONS_ATTRIBUTE]: column.rowActions ? "" : undefined }}
            style={stickyStyle(index)}
            className={cellClassName(column, index)}
          >
            {column.cell(row) ?? <EmptyValue />}
          </TableCell>
        ))}
      </TableRow>
    )
  }

  // Texte commun à toutes les listes admin : un écart de formulation d'un écran à l'autre se lirait
  // comme une différence de comportement. Seule l'icône reste celle de l'écran.
  const effectiveEmptyFiltered: EmptyStateContent = {
    icon: empty.icon,
    title: "Aucun résultat ne correspond à ces filtres",
    description: "Essayez une autre recherche ou modifiez les filtres actifs.",
  }

  if (rows.length === 0) {
    return <EmptyState {...empty} />
  }

  return (
    <div className="flex flex-col gap-2">
      <ListToolbar
        search={{ value: search, onChange: setSearch, placeholder: searchPlaceholder }}
        columns={
          hideableColumns.length > 0 ? (
            <OptionsPopover
              icon={Columns3}
              label="Colonnes"
              groups={[
                {
                  key: "columns",
                  title: "Colonnes affichées",
                  options: hideableColumns.map((column) => ({
                    key: column.key,
                    label: column.header,
                    checked: !hiddenColumnKeys.has(column.key),
                  })),
                },
              ]}
              onToggle={(_groupKey, key) => {
                toggleColumn(key)
              }}
              resetDisabled={isDefaultColumnState}
              onReset={resetColumns}
              open={columnsOpen}
              onOpenChange={setColumnsOpen}
            />
          ) : null
        }
        filters={
          facets && facets.length > 0 ? (
            <FacetFilter
              groups={facetGroups}
              selected={facetSelections}
              onToggle={toggleFacetValue}
              onReset={resetFacets}
              open={filterOpen}
              onOpenChange={setFilterOpen}
            />
          ) : null
        }
      />

      <div>
        <Card className="gap-0 overflow-hidden py-0">
          <Table
            className="table-fixed"
            // Sans ligne, l'état vide reste centré dans la partie visible.
            style={facetFilteredRows.length > 0 ? { minWidth: tableMinWidth } : undefined}
            containerClassName={SCROLL_AREA}
            containerRef={scrollAreaRef}
          >
            <TableHeader>
              <TableRow>
                {hasOrderColumn ? (
                  <TableHead
                    style={{ width: ORDER_COLUMN_WIDTH }}
                    className={cn("pr-1 pl-4 font-mono sm:left-0 sm:z-30", STICKY_HEAD_CELL)}
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="-ml-2.5 font-mono"
                      title="Revenir à l'ordre d'affichage"
                      onClick={() => {
                        setSort(null)
                        setPage(1)
                      }}
                    >
                      #
                    </Button>
                  </TableHead>
                ) : null}
                {visibleColumns.map((column, index) => renderHeaderCell(column, index))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {facetFilteredRows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={visibleColumns.length + colSpanOffset}
                    className="p-0 whitespace-normal"
                  >
                    <EmptyState
                      {...effectiveEmptyFiltered}
                      onReset={resetSearchAndFacets}
                      bordered={false}
                    />
                  </TableCell>
                </TableRow>
              ) : (
                renderItems.map((item) =>
                  item.type === "group" ? (
                    <GroupRow
                      key={`group-${item.key}`}
                      colSpan={visibleColumns.length + colSpanOffset}
                      label={item.label}
                      meta={item.meta}
                    />
                  ) : (
                    renderDataRow(item.row)
                  ),
                )
              )}
            </TableBody>
            {footer && facetFilteredRows.length > 0 ? (
              <TotalsFooter
                columns={visibleColumns.map((column, index) => ({
                  key: column.key,
                  className: cellClassName(column, index),
                  style: stickyStyle(index),
                }))}
                totals={footer(facetFilteredRows)}
              />
            ) : null}
          </Table>
        </Card>
      </div>

      {facetFilteredRows.length > 0 ? (
        <PaginationFooter
          count={facetFilteredRows.length}
          noun={noun}
          currentPage={currentPage}
          pageCount={pageCount}
          onPageChange={setPage}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={setRowsPerPage}
        />
      ) : null}
    </div>
  )
}
