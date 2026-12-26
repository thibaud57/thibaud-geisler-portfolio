import { CircleCheck, TriangleAlert } from "lucide-react"

import { TreasuryCardLabel } from "@/components/features/admin/finances/tresorerie/TreasuryCardLine"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { ThresholdView } from "@/lib/finances/treasury-views"
import { cn } from "@/lib/utils"

export function ThresholdsCard({ lines }: { lines: readonly ThresholdView[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Seuils d&apos;alerte</CardTitle>
        <CardDescription>Quatre repères de sécurité.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {lines.map(({ key, label, measure, ok }) => {
          const Icon = ok ? CircleCheck : TriangleAlert
          return (
            <div key={key} className="flex items-start gap-2">
              <span
                role="img"
                aria-label={ok ? "Respecté" : "Franchi"}
                className={cn(
                  "flex h-5 shrink-0 items-center",
                  ok ? "text-success" : "text-warning",
                )}
              >
                <Icon aria-hidden className="size-4" />
              </span>
              <TreasuryCardLabel label={label} hint={measure} />
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
