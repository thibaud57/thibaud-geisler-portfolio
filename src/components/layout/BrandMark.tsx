import { ThemedImage } from "@/components/layout/ThemedImage"
import { buildAssetUrl, FIXED_ASSETS } from "@/lib/assets"
import { cn } from "@/lib/utils"

export function BrandMark({ className }: { className?: string }) {
  return (
    <ThemedImage
      lightSrc={buildAssetUrl(FIXED_ASSETS["favicon-light"])}
      darkSrc={buildAssetUrl(FIXED_ASSETS["favicon-dark"])}
      alt="Thibaud Geisler"
      width={32}
      height={20}
      className={cn("h-auto w-6 object-contain", className)}
    />
  )
}
