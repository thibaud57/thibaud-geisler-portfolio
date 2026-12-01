import type { ReactNode } from "react"
import { MapPin } from "lucide-react"

import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"

/** Page d'où part un fil : lancement d'un job, page d'un tour de l'assistant. */
export function PageMarker({ children }: { children: ReactNode }) {
  return (
    <Marker>
      <MarkerIcon>
        <MapPin />
      </MarkerIcon>
      <MarkerContent>{children}</MarkerContent>
    </Marker>
  )
}
