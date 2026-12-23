import {
  InvoiceIndicators,
  InvoiceIndicatorsSkeleton,
} from "@/components/features/admin/comptabilite/facturation/InvoiceIndicators"
import { InvoicesTable } from "@/components/features/admin/comptabilite/facturation/InvoicesTable"
import { NewInvoiceHeaderButton } from "@/components/features/admin/comptabilite/facturation/NewInvoiceHeaderButton"
import { invoiceSkeletonWidths } from "@/components/features/admin/comptabilite/facturation/invoice-table-widths"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { INVOICE_VIEW_PAGES, type InvoiceView } from "@/lib/comptabilite/invoice-views"
import { invoiceIndicators } from "@/lib/comptabilite/invoices"
import { findBillingDataForAdmin, type BillingData } from "@/server/queries/comptabilite"

interface Props {
  view: InvoiceView
}

interface SectionProps extends Props {
  billing: Promise<BillingData>
}

async function InvoicesSection({ view, billing }: SectionProps) {
  const data = await billing
  const indicators = invoiceIndicators(
    data.invoices.map(({ issuedOn, paidOn, amounts }) => ({
      issuedOn,
      paidOn,
      htCents: amounts.htCents,
    })),
    data.today.getUTCFullYear(),
  )
  return (
    <>
      <InvoiceIndicators indicators={indicators} />
      <InvoicesTable data={data} view={view} />
    </>
  )
}

export function InvoicesViewPage({ view }: Props) {
  const { title, subtitle } = INVOICE_VIEW_PAGES[view]
  // Une seule lecture, partagée par le bouton et la table.
  const billing = findBillingDataForAdmin(new Date())

  return (
    <AdminListPage
      title={title}
      subtitle={subtitle}
      actions={<NewInvoiceHeaderButton data={billing} />}
      fallback={
        <>
          <InvoiceIndicatorsSkeleton />
          <DataTableSkeleton columnWidths={invoiceSkeletonWidths(view)} />
        </>
      }
    >
      <InvoicesSection view={view} billing={billing} />
    </AdminListPage>
  )
}
