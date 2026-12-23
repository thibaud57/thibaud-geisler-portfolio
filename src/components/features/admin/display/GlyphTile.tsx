import { TILE_SIZE_CLASSES } from "@/components/features/admin/display/tile-sizes"
import type { IconComponent } from "@/lib/icons"
import { cn } from "@/lib/utils"

const GLYPH_SIZES = { md: 16, lg: 24 } as const

interface Props {
  icon: IconComponent
  size?: keyof typeof GLYPH_SIZES
}

export function GlyphTile({ icon: Icon, size = "md" }: Props) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center border border-border bg-card text-muted-foreground",
        TILE_SIZE_CLASSES[size],
      )}
    >
      <Icon size={GLYPH_SIZES[size]} />
    </span>
  )
}
