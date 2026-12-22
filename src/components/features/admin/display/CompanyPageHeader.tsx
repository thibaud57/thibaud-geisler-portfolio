import type { ReactNode } from "react"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import {
  ADMIN_SCREEN_TITLE_CLASS,
  PHONE_COMPACT_BUTTONS,
} from "@/components/layout/admin/AdminPageShell"
import { Badge } from "@/components/ui/badge"
import { StatusDot } from "@/components/ui/status-dot"
import { cn } from "@/lib/utils"

interface Props {
  company: { name: string; logoFilename: string | null }
  subtitle: ReactNode
  via: string | null
  ongoing?: boolean
  actions?: ReactNode
}

export function HeaderSubtitle({ children }: { children: string }) {
  return (
    <p className="flex min-w-0 text-sm text-muted-foreground">
      <TruncateTooltip className="min-w-0">{children}</TruncateTooltip>
    </p>
  )
}

// Seul `h1` de la page : le nom de l'entreprise.
export function CompanyPageHeader({ company, subtitle, via, ongoing = false, actions }: Props) {
  return (
    <div className="flex flex-wrap items-start gap-4">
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
      {ongoing || actions !== undefined ? (
        // Jamais coupé : le groupe passe entier à la ligne quand la place manque.
        <div
          className={cn("flex max-w-full flex-nowrap items-center gap-2", PHONE_COMPACT_BUTTONS)}
        >
          {ongoing ? (
            <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap text-muted-foreground">
              <StatusDot tone="success" />
              En cours
            </span>
          ) : null}
          {actions}
        </div>
      ) : null}
    </div>
  )
}
