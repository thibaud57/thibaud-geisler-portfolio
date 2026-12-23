"use client"

import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { AssetFrame } from "@/components/features/admin/assets/AssetFrame"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { folderLabelOfAssetKey, nameOfAssetKey } from "@/lib/assets"
import { cn } from "@/lib/utils"

interface Props {
  assetKey: string
  sizes: string
  // Vignette à gauche du nom plutôt qu'au-dessus : une ligne de vue détail, pas une tuile de grille.
  row?: boolean
  caption?: { readonly name: string; readonly folder: string }
}

export function AssetPreview({ assetKey, sizes, row = false, caption }: Props) {
  return (
    <div className={cn("flex min-w-0", row ? "items-center gap-3" : "flex-col gap-2")}>
      <AssetFrame
        assetKey={assetKey}
        sizes={sizes}
        className={cn(row && "w-28 shrink-0 group-hover:border-primary")}
      />

      <div className="min-w-0">
        <TruncateTooltip className="block w-full text-sm font-medium">
          {caption?.name ?? nameOfAssetKey(assetKey)}
        </TruncateTooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={cn(
                "block truncate text-xs text-muted-foreground",
                caption === undefined && "font-mono",
              )}
            >
              {caption?.folder ?? `${folderLabelOfAssetKey(assetKey)}/`}
            </span>
          </TooltipTrigger>
          <TooltipContent>{assetKey}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
