import type { ComponentProps, ReactNode } from "react"
import Link from "next/link"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { IconComponent } from "@/lib/icons"

// Trois badges et le « +N » tiennent sur deux rangées ; une vue détail passe `max={Infinity}`.
const MAX_VISIBLE = 3

export interface LinkedBadge {
  key: string
  label: string
  href: ComponentProps<typeof Link>["href"] | null
}

interface Props {
  labels: readonly (string | LinkedBadge)[]
  // Complète l'aria-label du « +N » : « Voir les secteurs supplémentaires : … ».
  noun: string
  max?: number
  // Une rangée réservée (rattachements d'une tuile) ne montre rien tant qu'elle est vide.
  empty?: ReactNode
  icons?: Partial<Record<string, IconComponent | null>>
}

export function BadgeList({
  labels,
  noun,
  max = MAX_VISIBLE,
  empty = <EmptyValue />,
  icons,
}: Props) {
  if (labels.length === 0) return empty
  const items = labels.map((item) =>
    typeof item === "string" ? { key: item, label: item, href: null } : item,
  )
  const shown = items.slice(0, max)
  const hidden = items.slice(max).map((item) => item.label)

  return (
    <div className="flex flex-wrap gap-1">
      {shown.map(({ key, label, href }) =>
        href ? (
          <Badge key={key} variant="secondary" asChild>
            <Link href={href} prefetch={false}>
              {label}
            </Link>
          </Badge>
        ) : (
          <EnumBadge key={key} label={label} icon={icons?.[label] ?? null} />
        ),
      )}
      {hidden.length > 0 ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge variant="outline" asChild>
              <button
                type="button"
                aria-label={`Voir les ${noun} supplémentaires : ${hidden.join(" · ")}`}
              >
                +{hidden.length}
              </button>
            </Badge>
          </TooltipTrigger>
          <TooltipContent>{hidden.join(" · ")}</TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  )
}
