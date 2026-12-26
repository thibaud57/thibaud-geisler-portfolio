import { LinkedInvoices } from "@/components/features/admin/comptabilite/LinkedInvoices"
import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { TreasuryCardLine } from "@/components/features/admin/finances/tresorerie/TreasuryCardLine"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatEuroCents } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import { countOf } from "@/lib/text"
import type { TreasuryData } from "@/server/queries/treasury"

export function ReceivablesCard({ receivables }: { receivables: TreasuryData["receivables"] }) {
  const { count, totalCents, invoices, oldestLateDays, lastPaid } = receivables

  return (
    <Card>
      <CardHeader>
        <CardTitle>Encours client</CardTitle>
        <CardDescription>Facturé, pas encore encaissé.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <TreasuryCardLine label="En attente d'encaissement" hint={countOf(count, "facture")}>
          {formatEuroCents(totalCents)}
        </TreasuryCardLine>
        <TreasuryCardLine label="Factures">
          <LinkedInvoices invoices={invoices} max={1} />
        </TreasuryCardLine>
        <TreasuryCardLine label="Retard le plus ancien">
          {oldestLateDays > 0 ? countOf(oldestLateDays, "jour") : "Aucun"}
        </TreasuryCardLine>
        <TreasuryCardLine label="Dernier encaissement" hint={lastPaid?.number}>
          {lastPaid ? formatDateOnly(lastPaid.paidOn) : <EmptyValue />}
        </TreasuryCardLine>
      </CardContent>
    </Card>
  )
}
