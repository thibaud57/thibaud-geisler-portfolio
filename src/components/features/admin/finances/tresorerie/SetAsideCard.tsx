import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { WarningLabel } from "@/components/features/admin/display/WarningLabel"
import { CardLine } from "@/components/features/admin/display/CardLine"
import { Card, CardContent } from "@/components/ui/card"
import { formatEuroCents } from "@/lib/currency"
import type { SetAsideLine } from "@/lib/finances/treasury-views"

export function SetAsideCard({ lines }: { lines: readonly SetAsideLine[] }) {
  return (
    <Card>
      <CardHeading title="À isoler" description="Encaissé, mais dû à l'État." />
      <CardContent className="flex flex-col gap-3">
        {lines.map(({ label, basis, cents, gap }) => (
          <div key={label} className="flex flex-col gap-1">
            <CardLine label={label} hint={basis}>
              {formatEuroCents(cents)}
            </CardLine>
            {gap ? (
              <p className="text-xs">
                <WarningLabel>{gap}</WarningLabel>
              </p>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
