"use client"

import { useCallback, useMemo, useState } from "react"

import { DeletePurchaseDialog } from "@/components/features/admin/comptabilite/achats/DeletePurchaseDialog"
import { purchaseColumns } from "@/components/features/admin/comptabilite/achats/purchase-columns"
import { buildPurchaseDetail } from "@/components/features/admin/comptabilite/achats/purchase-detail"
import { PurchaseFormDialog } from "@/components/features/admin/comptabilite/achats/PurchaseFormDialog"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { DataTable } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import type { Sections } from "@/components/features/admin/table/sections"
import { actionsColumn, enumFacet, yearFacet } from "@/components/features/admin/table/table-cells"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { Facet } from "@/lib/admin/facets"
import {
  missingInvoicesAlert,
  purchaseGroupMeta,
  purchaseTotals,
  purchaseYear,
} from "@/lib/comptabilite/purchase-views"
import {
  PURCHASE_CATEGORY_LABELS,
  PURCHASE_FIELD_LABELS as LABELS,
  PURCHASE_STATUS_LABELS,
} from "@/lib/comptabilite/purchases"
import { formatEuroCents } from "@/lib/currency"
import { PurchaseIcon } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import type { AdminPurchase } from "@/server/queries/comptabilite"

type FacetKey = "year" | "category" | "status" | "supplier"

function buildFacets(
  purchases: readonly AdminPurchase[],
): readonly Facet<AdminPurchase, FacetKey>[] {
  // Seules les catégories présentes se filtrent.
  const categories = keysOf(PURCHASE_CATEGORY_LABELS).filter((category) =>
    purchases.some((purchase) => purchase.category === category),
  )
  const suppliers = [...new Set(purchases.map(({ supplier }) => supplier))].toSorted((a, b) =>
    a.localeCompare(b, "fr"),
  )

  return [
    yearFacet(LABELS.year, purchases.map(purchaseYear), purchaseYear),
    enumFacet(
      "category",
      LABELS.category,
      categories,
      PURCHASE_CATEGORY_LABELS,
      (row: AdminPurchase) => row.category,
    ),
    enumFacet(
      "status",
      LABELS.status,
      keysOf(PURCHASE_STATUS_LABELS),
      PURCHASE_STATUS_LABELS,
      (row: AdminPurchase) => row.status,
    ),
    {
      key: "supplier",
      label: LABELS.supplier,
      options: suppliers.map((supplier) => ({ value: supplier, label: supplier })),
      values: (row) => [row.supplier],
    },
  ]
}

const SECTIONS: Sections<AdminPurchase> = {
  key: (row) => String(purchaseYear(row)),
  label: (year) => year,
  compare: (a, b) => b.localeCompare(a),
  column: "year",
  meta: purchaseGroupMeta,
}

function footer(purchases: readonly AdminPurchase[]) {
  const totals = purchaseTotals(purchases)
  return {
    ht: formatEuroCents(totals.htCents),
    ttc: formatEuroCents(totals.ttcCents),
    recoverable: formatEuroCents(totals.recoverableCents),
  }
}

interface Props {
  purchases: readonly AdminPurchase[]
  // null : franchise.
  vatLiableSince: Date | null
}

export function PurchasesTable({ purchases, vatLiableSince }: Props) {
  // Survit à la désélection : « Modifier » ferme la vue détail avant d'ouvrir le formulaire.
  const [formTarget, setFormTarget] = useState<AdminPurchase | null>(null)
  const build = useCallback(
    (purchase: AdminPurchase) =>
      buildPurchaseDetail(purchase, () => {
        setFormTarget(purchase)
      }),
    [],
  )
  const { open: openDetail, dialog } = useRowDetail({ rows: purchases, build })
  const columns = useMemo(
    () => [
      ...purchaseColumns(),
      actionsColumn<AdminPurchase>((purchase) => (
        <>
          <EditRowButton
            label={`Modifier ${purchase.label}`}
            onClick={() => {
              setFormTarget(purchase)
            }}
          />
          <DeletePurchaseDialog purchase={purchase} />
        </>
      )),
    ],
    [],
  )
  const facets = useMemo(() => buildFacets(purchases), [purchases])
  const alert = missingInvoicesAlert(purchases)

  return (
    <>
      {alert ? (
        <Alert variant="warning">
          <AlertTitle>{alert.title}</AlertTitle>
          <AlertDescription>{alert.description}</AlertDescription>
        </Alert>
      ) : null}
      <DataTable
        rows={purchases}
        columns={columns}
        getRowId={(row) => row.id}
        sections={SECTIONS}
        footer={footer}
        onRowClick={openDetail}
        rowLabel={(row) => `${row.label}, ${row.supplier}`}
        facets={facets}
        searchPlaceholder="Rechercher un achat"
        noun="achat"
        empty={{
          icon: PurchaseIcon,
          title: "Aucun achat",
          description: "Aucun achat pour le moment. Enregistrez-en un via le bouton ci-dessus.",
        }}
      />
      {dialog}
      {formTarget ? (
        <PurchaseFormDialog
          key={formTarget.id}
          purchase={formTarget}
          vatLiableSince={vatLiableSince}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setFormTarget(null)
          }}
        />
      ) : null}
    </>
  )
}
