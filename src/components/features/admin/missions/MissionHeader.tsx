import type { ReactNode } from "react"

import { CompanyPageHeader } from "@/components/features/admin/display/CompanyPageHeader"
import { MissionSelect } from "@/components/features/admin/missions/MissionSelect"
import type { MissionHeaderProps } from "@/lib/missions/mission-view"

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
  return (
    <CompanyPageHeader
      company={client}
      subtitle={
        missions.length > 1 ? (
          <MissionSelect options={missions} selectedId={selectedId} />
        ) : (
          <p className="text-sm text-muted-foreground">{selectedTitle}</p>
        )
      }
      ongoing={ongoing}
      statusLabel={dayPhaseLabel}
      via={via}
      actions={actions}
    />
  )
}
