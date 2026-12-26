"use client"

import { useCallback, useMemo } from "react"
import { FilePenLine } from "lucide-react"

import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { CardTable } from "@/components/features/admin/detail/TableCard"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import {
  FEATURE_COLUMNS,
  type FeatureRow,
} from "@/components/features/admin/dev/projects/feature-columns"
import {
  buildFeatureDetail,
  type SplitFeature,
} from "@/components/features/admin/dev/projects/feature-detail"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { filteredEmptyContent } from "@/components/features/admin/table/EmptyState"
import { FacetToolbar } from "@/components/features/admin/table/FacetToolbar"
import { enumFacet } from "@/components/features/admin/table/table-cells"
import { useFacetedSearch } from "@/components/features/admin/table/use-faceted-search"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { StackedSkeleton } from "@/components/ui/stacked-skeleton"
import type { Facet } from "@/lib/admin/facets"
import { DEFAULT_PAGE_SIZE } from "@/lib/admin/pagination"
import { matchesQuery } from "@/lib/admin/search"
import {
  compareFeaturesByPhase,
  FEATURE_FIELD_LABELS,
  FEATURE_STATE_LABELS,
  FEATURE_STATES,
  PHASE_LABELS,
  phaseCountLabel,
  phaseProgress,
  splitTargetOf,
  UNREAD_FEATURES_MESSAGE,
  type TrackedFeature,
} from "@/lib/dev/features"
import type { DevProjectId } from "@/lib/ids"

const HEADING = {
  title: "Features",
  description: "Lues dans la BRAINSTORM et les specs du dépôt.",
} as const

const FACETS: readonly Facet<FeatureRow>[] = [
  enumFacet(
    "state",
    FEATURE_FIELD_LABELS.state,
    FEATURE_STATES,
    FEATURE_STATE_LABELS,
    (row: FeatureRow) => row.progress.state,
  ),
]

const matchesTitle = (row: FeatureRow, search: string): boolean => matchesQuery(search, row.title)

// Deux features peuvent partager un slug : la phase et le numéro les départagent.
const toRow = (feature: TrackedFeature): FeatureRow => ({
  ...feature,
  id: `${feature.phase}-${feature.slug}-${feature.number ?? 0}`,
})

interface Props {
  project: { readonly id: DevProjectId; readonly name: string; readonly repo: string }
  // `null` : la lecture du dépôt a échoué.
  features: readonly TrackedFeature[] | null
  // `null` : le projet ne se découpe pas.
  onSplit: SplitFeature | null
}

export function FeaturesCard({ project, features, onSplit }: Props) {
  const rows = useMemo(
    () => (features ?? []).map(toRow).toSorted(compareFeaturesByPhase),
    [features],
  )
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
    rows,
    matchesSearch: matchesTitle,
    facets: FACETS,
    pageSize: DEFAULT_PAGE_SIZE,
  })

  const build = useCallback(
    (row: FeatureRow) => buildFeatureDetail(row, { project, onSplit }),
    [project, onSplit],
  )
  // Une feature n'est pas une fiche de la base : sa vue reste hors de l'adresse et de l'assistant.
  const { open, dialog } = useRowDetail({ rows, build, inUrl: false, publish: false })

  if (features === null) {
    return (
      // Sans « Découper une feature » : la feature à découper serait inconnue.
      <Card>
        <CardHeading {...HEADING} />
        <CardContent>
          <EmptyNote>{UNREAD_FEATURES_MESSAGE}</EmptyNote>
        </CardContent>
      </Card>
    )
  }

  const action =
    onSplit === null ? null : (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          onSplit(splitTargetOf(features))
        }}
      >
        <FilePenLine aria-hidden data-icon="inline-start" />
        <CompactLabel>Découper une feature</CompactLabel>
      </Button>
    )

  // Le compteur d'un groupe est celui de sa phase entière, jamais des seules lignes filtrées.
  const phaseCounts = new Map(
    phaseProgress(features).map((progress) => [progress.phase, phaseCountLabel(progress)]),
  )
  const header = (
    <CardHeading {...HEADING} action={action}>
      {rows.length === 0 ? null : (
        <FacetToolbar
          search={{ value: search, onChange: setSearch, placeholder: "Rechercher une feature" }}
          filters={{
            groups: facetGroups,
            selected: facetSelections,
            onToggle: toggleFacet,
            onReset: resetFacets,
          }}
        />
      )}
    </CardHeading>
  )

  return (
    <>
      <CardTable
        header={header}
        noun="feature"
        columns={FEATURE_COLUMNS}
        rows={filteredRows}
        groups={{
          keyOf: (row) => PHASE_LABELS[row.phase],
          meta: ([first]) => (first && phaseCounts.get(first.phase)) ?? "",
        }}
        pagination={{
          page,
          onPageChange: setPage,
          rowsPerPage,
          onRowsPerPageChange: setRowsPerPage,
        }}
        getRowId={(row) => row.id}
        onRowClick={open}
        rowLabel={(row) => row.title}
        empty={
          rows.length === 0
            ? {
                icon: FilePenLine,
                title: "Aucune feature",
                description: "Rédigez la BRAINSTORM depuis Specs & docs.",
              }
            : filteredEmptyContent(FilePenLine)
        }
      />
      {dialog}
    </>
  )
}

export function FeaturesCardSkeleton() {
  return (
    <Card>
      <CardHeading {...HEADING} />
      <CardContent>
        <StackedSkeleton heights={["h-8", "h-10", "h-10", "h-10", "h-10"]} className="space-y-2" />
      </CardContent>
    </Card>
  )
}
