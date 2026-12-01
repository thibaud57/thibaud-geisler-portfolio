"use client"

import type { ReactNode } from "react"
import { CircleX } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"

export function ThreadErrorMarker({
  children,
  action,
}: {
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <Marker>
      <MarkerIcon className="text-destructive">
        <CircleX />
      </MarkerIcon>
      <MarkerContent>{children}</MarkerContent>
      {action}
    </Marker>
  )
}

function MarkerAction({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <Button size="xs" variant="outline" className="ml-auto" onClick={onClick}>
      {children}
    </Button>
  )
}

export const STREAM_LOST_TEXT = "Le fil ne répond plus"

/** Le fil ne suit plus le run : seul un rechargement de la page le reprend. */
export function StreamLostMarker() {
  return (
    <ThreadErrorMarker
      action={
        <MarkerAction
          onClick={() => {
            window.location.reload()
          }}
        >
          Recharger la page
        </MarkerAction>
      }
    >
      {STREAM_LOST_TEXT}
    </ThreadErrorMarker>
  )
}

/** Échec qu'un nouvel essai dans la même fenêtre peut lever, sans recharger la page. */
export function RetryMarker({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <ThreadErrorMarker action={<MarkerAction onClick={onRetry}>Réessayer</MarkerAction>}>
      {children}
    </ThreadErrorMarker>
  )
}
