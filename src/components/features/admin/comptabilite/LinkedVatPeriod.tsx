import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { vatPeriodDetailHref } from "@/lib/admin/routes"
import type { AdminPurchase } from "@/server/queries/comptabilite"

export function LinkedVatPeriod({ period }: { period: NonNullable<AdminPurchase["vatPeriod"]> }) {
  return (
    <BadgeList
      labels={[{ key: period.id, label: period.label, href: vatPeriodDetailHref(period.id) }]}
      noun="déclarations"
    />
  )
}
