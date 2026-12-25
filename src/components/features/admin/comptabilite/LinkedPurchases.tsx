import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { purchaseDetailHref } from "@/lib/admin/routes"
import type { PurchaseId } from "@/lib/ids"

interface Props {
  purchases: readonly { readonly id: PurchaseId; readonly label: string }[]
  // 1 sur une ligne de table, `Infinity` en vue détail.
  max: number
}

export function LinkedPurchases({ purchases, max }: Props) {
  return (
    <BadgeList
      labels={purchases.map(({ id, label }) => ({
        key: id,
        label,
        href: purchaseDetailHref(id),
      }))}
      max={max}
      noun="achats"
      // Un objet est un texte libre : sur une ligne de table, il se tronque au lieu de déborder.
      singleRow={max !== Infinity}
    />
  )
}
