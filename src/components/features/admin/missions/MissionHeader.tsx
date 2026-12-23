import type { ReactNode } from "react"

import { CompanyPageHeader } from "@/components/features/admin/display/CompanyPageHeader"
import { HeaderSubtitle } from "@/components/features/admin/display/RecordPageHeader"
import { MissionSelect } from "@/components/features/admin/missions/MissionSelect"
import type { MissionHeaderProps } from "@/lib/missions/mission-view"

export function MissionHeader({
  client,
  missions,
  selectedId,
  selectedTitle,
  via,
  actions,
}: MissionHeaderProps & { actions: ReactNode }) {
  return (
    <CompanyPageHeader
      company={client}
      subtitle={
        missions.length > 1 ? (
          <MissionSelect options={missions} selectedId={selectedId} />
        ) : (
          <HeaderSubtitle>{selectedTitle}</HeaderSubtitle>
        )
      }
      via={via}
      actions={actions}
    />
  )
}
