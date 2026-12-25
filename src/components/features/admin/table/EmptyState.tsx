import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { cn } from "@/lib/utils"

export interface EmptyStateContent {
  icon: LucideIcon
  title: string
  description: ReactNode
}

// Texte commun à toutes les listes admin : un écart de formulation d'un écran à l'autre se lirait comme une
// différence de comportement. Seule l'icône reste celle de l'écran.
export const filteredEmptyContent = (icon: LucideIcon): EmptyStateContent => ({
  icon,
  title: "Aucun résultat ne correspond à ces filtres",
  description: "Essayez une autre recherche ou modifiez les filtres actifs.",
})

interface Props extends EmptyStateContent {
  onReset?: () => void
  // Bordure pleine des surfaces admin, pas le border-dashed d'Empty. Désactivée dans une cellule de table, qui a la sienne.
  bordered?: boolean
  className?: string
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  onReset,
  bordered = true,
  className,
}: Props) {
  return (
    <Empty className={cn(bordered && "border border-solid", className)}>
      <EmptyHeader>
        <EmptyMedia className="text-muted-foreground">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {onReset ? (
        <EmptyContent>
          <Button type="button" variant="outline" size="sm" onClick={onReset}>
            Réinitialiser les filtres
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  )
}
