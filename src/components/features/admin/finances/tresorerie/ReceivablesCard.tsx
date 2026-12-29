import { LinkedInvoices } from "@/components/features/admin/comptabilite/LinkedInvoices"
import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { CardLine } from "@/components/features/admin/display/CardLine"
import { Card, CardContent } from "@/components/ui/card"
import { formatEuroCents } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import { countOf } from "@/lib/text"
import type { TreasuryData } from "@/server/queries/treasury"

export function ReceivablesCard({ receivables }: { receivables: TreasuryData["receivables"] }) {
  const { count, totalCents, invoices, oldestLateDays, lastPaid } = receivables

  return (
    <Card>
      <CardHeading title="Encours client" description="Facturé, pas encore encaissé." />
      <CardContent className="flex flex-col gap-3">
        <CardLine label="En attente d'encaissement" hint={countOf(count, "facture")}>
          {formatEuroCents(totalCents)}
        </CardLine>
        <CardLine label="Factures">
          <LinkedInvoices invoices={invoices} max={1} />
        </CardLine>
        <CardLine label="Retard le plus ancien">
          {oldestLateDays > 0 ? countOf(oldestLateDays, "jour") : "Aucun"}
        </CardLine>
        <CardLine label="Dernier encaissement" hint={lastPaid?.number}>
          {lastPaid ? formatDateOnly(lastPaid.paidOn) : <EmptyValue />}
        </CardLine>
      </CardContent>
    </Card>
  )
}
