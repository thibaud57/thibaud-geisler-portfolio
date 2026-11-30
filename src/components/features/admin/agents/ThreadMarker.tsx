import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import type { MarkerItem } from "@/lib/agent-jobs/thread"

import { RUN_STATUS_ICONS, RUN_STATUS_TONES } from "./run-status-display"

const SEPARATOR_TEXTS = {
  telegram: "Aussi envoyé sur Telegram",
  "follow-up": "Suite demandée",
} as const satisfies Record<Exclude<MarkerItem["kind"], "status">, string>

/** Ligne du fil qui ne vient pas de l'agent : le statut du run ou un séparateur. */
export function ThreadMarker({ item }: { item: MarkerItem }) {
  if (item.kind === "status") {
    const Icon = RUN_STATUS_ICONS[item.status]
    return (
      <Marker>
        <MarkerIcon className={RUN_STATUS_TONES[item.status]}>
          <Icon />
        </MarkerIcon>
        <MarkerContent>{item.text}</MarkerContent>
      </Marker>
    )
  }

  return (
    <Marker variant="separator">
      <MarkerContent>{SEPARATOR_TEXTS[item.kind]}</MarkerContent>
    </Marker>
  )
}
