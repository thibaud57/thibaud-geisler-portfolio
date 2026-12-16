import type { ReactNode } from "react"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { MissionSelect } from "@/components/features/admin/missions/MissionSelect"
import {
  ADMIN_SCREEN_TITLE_CLASS,
  PHONE_COMPACT_BUTTONS,
} from "@/components/layout/admin/AdminPageShell"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { StatusDot } from "@/components/ui/status-dot"
import type { MissionHeaderProps } from "@/lib/missions/mission-view"
import { cn } from "@/lib/utils"

// Seul `h1` de la page : le nom du client.
export function MissionHeader({
  client,
  missions,
  selectedId,
  selectedTitle,
  dayPhaseLabel,
  ongoing,
  via,
  actions,
}: MissionHeaderProps & { actions?: ReactNode }) {
  // Une mission terminée en direct n'a ni phase du jour ni badge : ni groupe vide, ni séparateur orphelin.
  const hasStatus = ongoing || via !== null

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="flex min-w-60 flex-1 items-center gap-3">
        <CompanyLogoTile logoFilename={client.logoFilename} size="lg" />
        <div className="flex min-w-0 flex-col">
          <h1 className={ADMIN_SCREEN_TITLE_CLASS}>{client.name}</h1>
          {missions.length > 1 ? (
            <MissionSelect options={missions} selectedId={selectedId} />
          ) : (
            <p className="text-sm text-muted-foreground">{selectedTitle}</p>
          )}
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
                {dayPhaseLabel ?? <span className="sr-only">En cours</span>}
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
