import type { ReactNode } from "react"

import { Empty, EmptyDescription } from "@/components/ui/empty"

// Cadre pointillé d'un bloc vide ou réservé : `Empty` pose le pointillé sans largeur de bordure.
export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <Empty className="border">
      <EmptyDescription>{children}</EmptyDescription>
    </Empty>
  )
}
