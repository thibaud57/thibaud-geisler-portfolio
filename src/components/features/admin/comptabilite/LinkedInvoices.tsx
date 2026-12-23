import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { invoiceDetailHref } from "@/lib/admin/routes"
import type { InvoiceId } from "@/lib/ids"

interface Props {
  invoices: readonly { readonly id: InvoiceId; readonly number: string }[]
  // 1 sur une ligne de table, `Infinity` en vue détail.
  max: number
}

export function LinkedInvoices({ invoices, max }: Props) {
  return (
    <BadgeList
      labels={invoices.map(({ id, number }) => ({
        key: id,
        label: number,
        href: invoiceDetailHref(id),
      }))}
      max={max}
      noun="factures"
    />
  )
}
