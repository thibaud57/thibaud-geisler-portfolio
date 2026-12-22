import type { ReactNode } from "react"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import {
  ADMIN_SCREEN_TITLE_CLASS,
  PHONE_COMPACT_BUTTONS,
} from "@/components/layout/admin/AdminPageShell"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

interface HeadingProps {
  company: { name: string; logoFilename: string | null }
  subtitle: ReactNode
  via: string | null
}

interface Props extends HeadingProps {
  actions: ReactNode
}

export function HeaderSubtitle({ children }: { children: string }) {
  return (
    <p className="flex min-w-0 text-sm text-muted-foreground">
      <TruncateTooltip className="min-w-0">{children}</TruncateTooltip>
    </p>
  )
}

// Seul `h1` de la page : le nom de l'entreprise.
export function CompanyHeading({ company, subtitle, via }: HeadingProps) {
  return (
    <div className="flex min-w-60 flex-1 items-center gap-3">
      <CompanyLogoTile logoFilename={company.logoFilename} size="lg" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className={ADMIN_SCREEN_TITLE_CLASS}>{company.name}</h1>
          {via === null ? null : <Badge variant="secondary">{via}</Badge>}
        </div>
        {subtitle}
      </div>
    </div>
  )
}

export function CompanyPageHeader({ actions, ...heading }: Props) {
  return (
    <div className="flex flex-wrap items-start gap-4">
      <CompanyHeading {...heading} />
      {/* Jamais coupé : le groupe passe entier à la ligne quand la place manque. */}
      <div className={cn("flex max-w-full flex-nowrap items-center gap-2", PHONE_COMPACT_BUTTONS)}>
        {actions}
      </div>
    </div>
  )
}
