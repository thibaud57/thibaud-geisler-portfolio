import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import type { RunStatus } from "@/generated/agent-os"
import type { MarkerItem } from "@/lib/agent-jobs/thread"
import { TONE_TEXT_CLASS } from "@/lib/tone"

import { RUN_STATUS_ICONS, RUN_STATUS_TONES } from "./run-status-display"

const SEPARATOR_TEXTS = {
  telegram: "Aussi envoyé sur Telegram",
  "follow-up": "Suite demandée",
} as const satisfies Record<Exclude<MarkerItem["kind"], "status">, string>

export function StatusMarker({ status, children }: { status: RunStatus; children: string }) {
  const Icon = RUN_STATUS_ICONS[status]
  return (
    <Marker>
      <MarkerIcon className={TONE_TEXT_CLASS[RUN_STATUS_TONES[status]]}>
        <Icon />
      </MarkerIcon>
      <MarkerContent>{children}</MarkerContent>
    </Marker>
  )
}

export function SeparatorMarker({ children }: { children: string }) {
  return (
    <Marker variant="separator">
      <MarkerContent>{children}</MarkerContent>
    </Marker>
  )
}

/** Pied d'un fil dont le run avance sans rien montrer. */
export function WorkingMarker({ label }: { label: string }) {
  return (
    <Marker role="status">
      <MarkerContent className="shimmer">{label}</MarkerContent>
    </Marker>
  )
}

/** Ligne du fil qui ne vient pas de l'agent : le statut du run ou un séparateur. */
export function ThreadMarker({ item }: { item: MarkerItem }) {
  return item.kind === "status" ? (
    <StatusMarker status={item.status}>{item.text}</StatusMarker>
  ) : (
    <SeparatorMarker>{SEPARATOR_TEXTS[item.kind]}</SeparatorMarker>
  )
}
