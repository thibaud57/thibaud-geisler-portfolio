import { WarningLabel } from "@/components/features/admin/display/WarningLabel"
import { TreasuryCardLine } from "@/components/features/admin/finances/tresorerie/TreasuryCardLine"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatEuroCents } from "@/lib/currency"
import type { SetAsideLine } from "@/lib/finances/treasury-views"

export function SetAsideCard({ lines }: { lines: readonly SetAsideLine[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>À isoler</CardTitle>
        <CardDescription>Encaissé, mais dû à l&apos;État.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {lines.map(({ label, basis, cents, gap }) => (
          <div key={label} className="flex flex-col gap-1">
            <TreasuryCardLine label={label} hint={basis}>
              {formatEuroCents(cents)}
            </TreasuryCardLine>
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
