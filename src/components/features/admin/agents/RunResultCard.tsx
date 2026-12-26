import type { ReactNode } from "react"

import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { Card, CardContent } from "@/components/ui/card"
import { Trace } from "@/components/ui/trace"

/** « Résultat » d'une page : ce que le run a produit, une ligne de trace par chose. */
export function RunResultCard({ children }: { children: ReactNode }) {
  return (
    <Card size="sm">
      <CardHeading title="Résultat" />
      <CardContent>
        <Trace>{children}</Trace>
      </CardContent>
    </Card>
  )
}
