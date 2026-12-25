import type { ComponentProps, ReactNode } from "react"
import Link from "next/link"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { IconComponent } from "@/lib/icons"
import { cn } from "@/lib/utils"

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
  singleRow?: boolean
}

interface ListBadgeProps extends Pick<LinkedBadge, "label" | "href"> {
  icon: IconComponent | null
  truncated: boolean
}

function ListBadge({ label, href, icon: Icon, truncated }: ListBadgeProps) {
  const content = (
    <>
      {Icon ? <Icon aria-hidden data-icon="inline-start" /> : null}
      {truncated ? (
        <TruncateTooltip>{label}</TruncateTooltip>
      ) : (
        <span className="truncate">{label}</span>
      )}
    </>
  )
  return (
    // Un libellé plus large que la liste se tronque au lieu d'en sortir.
    <Badge
      variant="secondary"
      className={cn("max-w-full", truncated && "min-w-0 shrink")}
      asChild={!!href}
    >
      {href ? (
        <Link href={href} prefetch={false}>
          {content}
        </Link>
      ) : (
        content
      )}
    </Badge>
  )
}

export function BadgeList({
  labels,
  noun,
  max = MAX_VISIBLE,
  empty = <EmptyValue />,
  icons,
  singleRow = false,
}: Props) {
  if (labels.length === 0) return empty
  const items = labels.map((item) =>
    typeof item === "string" ? { key: item, label: item, href: null } : item,
  )
  const shown = items.slice(0, max)
  const hidden = items.slice(max).map((item) => item.label)

  return (
    <div className={cn("flex gap-1", singleRow ? "min-w-0" : "flex-wrap")}>
      {shown.map(({ key, label, href }) => (
        <ListBadge
          key={key}
          label={label}
          href={href}
          icon={icons?.[label] ?? null}
          truncated={singleRow}
        />
      ))}
      {hidden.length > 0 ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge variant="outline" className="shrink-0" asChild>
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
