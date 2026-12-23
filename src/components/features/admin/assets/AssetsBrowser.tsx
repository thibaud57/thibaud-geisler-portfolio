"use client"

import { useState } from "react"
import { Copy, ExternalLink, Images, Link as LinkIcon } from "lucide-react"
import { toast } from "sonner"

import { AssetPreview } from "@/components/features/admin/assets/AssetPreview"
import { DeleteAssetDialog } from "@/components/features/admin/assets/DeleteAssetDialog"
import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { EmptyState } from "@/components/features/admin/table/EmptyState"
import { FacetFilter } from "@/components/features/admin/table/FacetFilter"
import { ListToolbar } from "@/components/features/admin/table/ListToolbar"
import { PaginationFooter } from "@/components/features/admin/table/PaginationFooter"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { Card, CardContent } from "@/components/ui/card"
import { useFacetedSearch } from "@/components/features/admin/table/use-faceted-search"
import type { Facet } from "@/lib/admin/facets"
import {
  buildAssetUrl,
  folderLabelOfAsset,
  isPdfAssetKey,
  matchesAssetTile,
  type AssetTile as AssetTileData,
} from "@/lib/assets"
import { DEFAULT_PAGE_SIZE } from "@/lib/admin/pagination"
import { STORED_FOLDERS, storedFolderOf } from "@/lib/asset-keys"

interface Props {
  assets: readonly AssetTileData[]
  initialSearch?: string
}

function kindOf(key: string): "image" | "pdf" {
  return isPdfAssetKey(key) ? "pdf" : "image"
}

function formatSize(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`
}

const FACETS: readonly Facet<AssetTileData>[] = [
  {
    key: "folder",
    label: "Dossier",
    options: STORED_FOLDERS.map(({ folder, domain, label }) => ({
      value: folder,
      label,
      section: domain,
    })),
    values: (asset) => {
      const stored = storedFolderOf(asset.key)
      return stored ? [stored.folder] : []
    },
  },
  {
    key: "nature",
    label: "Nature",
    options: [
      { value: "image", label: "Image" },
      { value: "pdf", label: "PDF" },
    ],
    values: (asset) => [kindOf(asset.key)],
  },
]

export function AssetsBrowser({ assets, initialSearch = "" }: Props) {
  const [filterOpen, setFilterOpen] = useState(false)
  const {
    search,
    setSearch,
    setPage,
    rowsPerPage,
    setRowsPerPage,
    facetSelections,
    filteredRows: filteredAssets,
    facetGroups,
    toggleFacet,
    resetFacets,
    resetSearchAndFacets,
    paginate,
  } = useFacetedSearch({
    rows: assets,
    matchesSearch: matchesAssetTile,
    facets: FACETS,
    initialSearch,
    pageSize: DEFAULT_PAGE_SIZE,
  })

  const { currentPage, pageCount, pageItems: paginatedAssets } = paginate(filteredAssets)

  function handleCopyPath(asset: AssetTileData) {
    const path = buildAssetUrl(asset.key)
    navigator.clipboard
      .writeText(path)
      .then(() => {
        toast.success("Chemin copié")
      })
      .catch(() => {
        toast.error("La copie a échoué")
      })
  }

  if (assets.length === 0) {
    return (
      <EmptyState
        icon={Images}
        title="Aucun asset"
        description="Aucun asset pour le moment. Déposez-en un via le bouton ci-dessus."
      />
    )
  }

  const facetSummary = facetGroups
    .flatMap((group) =>
      group.options
        .filter((option) => facetSelections[group.key]?.has(option.value))
        .map((option) => option.label),
    )
    .join(", ")

  return (
    <div className="flex flex-col gap-2">
      <ListToolbar
        search={{
          value: search,
          onChange: setSearch,
          placeholder: "Rechercher un fichier ou un dossier",
        }}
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
      />

      {filteredAssets.length === 0 ? (
        <EmptyState
          icon={Images}
          title="Aucun résultat ne correspond à ces filtres"
          description="Essayez une autre recherche ou modifiez les filtres actifs."
          onReset={resetSearchAndFacets}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {paginatedAssets.map((asset) => (
              <AssetTile
                key={asset.key}
                asset={asset}
                onCopyPath={() => {
                  handleCopyPath(asset)
                }}
              />
            ))}
          </div>

          <PaginationFooter
            count={filteredAssets.length}
            noun="fichier"
            suffix={facetSummary}
            currentPage={currentPage}
            pageCount={pageCount}
            onPageChange={setPage}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={setRowsPerPage}
          />
        </>
      )}
    </div>
  )
}

function AssetTile({ asset, onCopyPath }: { asset: AssetTileData; onCopyPath: () => void }) {
  const { key, name, usedBy } = asset

  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-2">
        <AssetPreview
          assetKey={key}
          sizes="200px"
          caption={{ name, folder: folderLabelOfAsset(key) }}
        />

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{formatSize(asset.size)}</span>
          <span className="inline-flex gap-0">
            <RowActionButton asChild aria-label={`Ouvrir ${name}`}>
              <a href={buildAssetUrl(key)} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-4" />
              </a>
            </RowActionButton>
            <RowActionButton aria-label={`Copier le chemin de ${name}`} onClick={onCopyPath}>
              <Copy className="size-4" />
            </RowActionButton>
            <DeleteAssetDialog assetKey={key} name={name} usedBy={usedBy} />
          </span>
        </div>

        <div className="flex items-center gap-1.5 border-t border-border pt-2 text-muted-foreground">
          <LinkIcon aria-hidden className="size-3 shrink-0" />
          {/* Rangée réservée sur toutes les tuiles : vide, elle ne montre rien, pas même un tiret. */}
          <BadgeList labels={usedBy} noun="rattachements" empty={null} max={1} singleRow />
        </div>
      </CardContent>
    </Card>
  )
}
