"use client"

import { AssetImage } from "@/components/features/admin/assets/AssetImage"
import { TILE_SIZE_CLASSES } from "@/components/features/admin/display/tile-sizes"
import { useImageFallback } from "@/components/features/public/projects/use-image-fallback"
import { cn } from "@/lib/utils"

const SIZES = {
  sm: { box: TILE_SIZE_CLASSES.sm, imgSizes: "16px" },
  md: { box: TILE_SIZE_CLASSES.md, imgSizes: "28px" },
  lg: { box: TILE_SIZE_CLASSES.lg, imgSizes: "48px" },
} as const

interface Props {
  logoFilename: string | null
  size?: keyof typeof SIZES
  className?: string
}

export function CompanyLogoTile({ logoFilename, size = "md", className }: Props) {
  const { showImage, onError } = useImageFallback(logoFilename)
  const { box, imgSizes } = SIZES[size]
  const hasImage = showImage && logoFilename !== null
  return (
    // contain sur fond neutre, comme tout aperçu de fichier (docs/DESIGN.md § Mapping Composants) : un
    // logo horizontal recadré en carré n'en garde que deux lettres. Le dégradé ne signale qu'un
    // logo manquant.
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden border border-border",
        hasImage ? "bg-muted" : "bg-linear-to-br from-primary/20 to-accent/20",
        box,
        className,
      )}
    >
      {hasImage ? (
        <AssetImage
          assetKey={logoFilename}
          alt=""
          fill
          sizes={imgSizes}
          className="object-contain"
          onError={onError}
        />
      ) : null}
    </span>
  )
}
