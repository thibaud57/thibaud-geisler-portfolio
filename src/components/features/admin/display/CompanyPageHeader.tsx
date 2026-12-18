import type { ReactNode } from "react"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import {
  ADMIN_SCREEN_TITLE_CLASS,
  PHONE_COMPACT_BUTTONS,
} from "@/components/layout/admin/AdminPageShell"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { StatusDot } from "@/components/ui/status-dot"
import { cn } from "@/lib/utils"

interface Props {
  company: { name: string; logoFilename: string | null }
  subtitle: ReactNode
  ongoing: boolean
  statusLabel: string | null
  via: string | null
  actions?: ReactNode
}

// Seul `h1` de la page : le nom de l'entreprise.
export function CompanyPageHeader({
  company,
  subtitle,
  ongoing,
  statusLabel,
  via,
  actions,
}: Props) {
  // Sans état en cours ni intermédiaire : ni groupe vide, ni séparateur orphelin.
  const hasStatus = ongoing || via !== null

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="flex min-w-60 flex-1 items-center gap-3">
        <CompanyLogoTile logoFilename={company.logoFilename} size="lg" />
        <div className="flex min-w-0 flex-col">
          <h1 className={ADMIN_SCREEN_TITLE_CLASS}>{company.name}</h1>
          {subtitle}
        </div>
      </div>
      <div
        className={cn(
          "flex max-w-full flex-wrap items-center gap-2 sm:justify-end",
          PHONE_COMPACT_BUTTONS,
        )}
      >
        {hasStatus ? (
          <div className="flex items-center gap-2">
            {ongoing ? (
              <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap text-muted-foreground">
                <StatusDot tone="success" />
                {statusLabel ?? <span className="sr-only">En cours</span>}
              </span>
            ) : null}
            {via === null ? null : <Badge variant="secondary">{via}</Badge>}
          </div>
        ) : null}
        {actions === undefined ? null : (
          // Jamais coupé : le groupe passe entier à la ligne quand la place manque.
          <div className="flex flex-nowrap items-center gap-2">
            {hasStatus ? <Separator orientation="vertical" className="max-sm:hidden" /> : null}
            {actions}
          </div>
        )}
      </div>
    </div>
  )
}
