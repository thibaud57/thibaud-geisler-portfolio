import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import type { IconComponent } from "@/lib/icons"

interface Props {
  href: string
  label: string
  icon: IconComponent
}

export function ExternalRowLink({ href, label, icon: Icon }: Props) {
  return (
    <RowActionButton aria-label={label} asChild>
      <a href={href} target="_blank" rel="noopener noreferrer">
        <Icon className="size-4" aria-hidden />
      </a>
    </RowActionButton>
  )
}
