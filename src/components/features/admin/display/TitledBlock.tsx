import type { ReactNode } from "react"

import { LABEL_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"

interface Props {
  title?: string
  // Compte discret à côté du titre (« 2 sur 5 »).
  meta?: string
  action?: ReactNode
  // Nombre d'éléments de la grille : la seule règle de disposition de l'admin, deux colonnes dès
  // qu'il y en a plus d'un, vit ici et nulle part ailleurs (docs/DESIGN.md § Mapping Composants).
  count: number
  className?: string
  gridClassName?: string
  children: ReactNode
}

export function TitledBlock({
  title,
  meta,
  action,
  count,
  className,
  gridClassName,
  children,
}: Props) {
  const heading = title ? <h3 className={cn(LABEL_CLASS, "text-balance")}>{title}</h3> : null

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {heading && (meta || action) ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            {heading}
            {meta ? (
              <span className="text-xs text-muted-foreground tabular-nums">{meta}</span>
            ) : null}
          </div>
          {action}
        </div>
      ) : (
        heading
      )}
      <div className={cn("grid gap-3 gap-x-4", count > 1 && "sm:grid-cols-2", gridClassName)}>
        {children}
      </div>
    </div>
  )
}
