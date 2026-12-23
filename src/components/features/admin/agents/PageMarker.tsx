import type { ReactNode } from "react"
import { MapPin } from "lucide-react"

import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import type { IconComponent } from "@/lib/icons"

/** Ligne d'un fil qui n'est pas un tour : un glyphe et son texte. */
export function IconMarker({ icon: Icon, children }: { icon: IconComponent; children: ReactNode }) {
  return (
    <Marker>
      <MarkerIcon>
        <Icon />
      </MarkerIcon>
      <MarkerContent>{children}</MarkerContent>
    </Marker>
  )
}

/** Page d'où part un fil : lancement d'un job, page d'un tour de l'assistant. */
export function PageMarker({ children }: { children: ReactNode }) {
  return <IconMarker icon={MapPin}>{children}</IconMarker>
}
