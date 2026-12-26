import type { ReactNode } from "react"
import { MapPin } from "lucide-react"

import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import type { IconComponent } from "@/lib/icons"
import { TONE_TEXT_CLASS, type Tone } from "@/lib/tone"

interface Props {
  icon: IconComponent
  // Colore le seul glyphe.
  tone?: Tone
  action?: ReactNode
  children: ReactNode
}

/** Ligne d'un fil qui n'est pas un tour : un glyphe et son texte. */
export function IconMarker({ icon: Icon, tone, action, children }: Props) {
  return (
    <Marker>
      <MarkerIcon className={tone && TONE_TEXT_CLASS[tone]}>
        <Icon />
      </MarkerIcon>
      <MarkerContent>{children}</MarkerContent>
      {action}
    </Marker>
  )
}

/** Page d'où part un fil : lancement d'un job, page d'un tour de l'assistant. */
export function PageMarker({ children }: { children: ReactNode }) {
  return <IconMarker icon={MapPin}>{children}</IconMarker>
}
