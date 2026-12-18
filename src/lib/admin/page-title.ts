import { ADMIN_ACCOUNT_ITEMS } from "@/config/admin-account-items"
import { ADMIN_NAV_GROUPS, MISSION_NAV_LABEL, isAdminNavItemActive } from "@/config/admin-nav-items"
import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"

const NAV_ITEMS = ADMIN_NAV_GROUPS.flatMap((group) =>
  "items" in group ? group.items : "footerItems" in group ? group.footerItems : [],
)

export function adminPageTitleOf(pathname: string): string {
  const item = NAV_ITEMS.find(({ href }) => href && isAdminNavItemActive(pathname, href))
  if (item) return item.label

  if (isAdminNavItemActive(pathname, ADMIN_MISSIONS_PATH)) return MISSION_NAV_LABEL

  return (
    ADMIN_ACCOUNT_ITEMS.find(({ href }) => isAdminNavItemActive(pathname, href))?.label ??
    "Espace admin"
  )
}
