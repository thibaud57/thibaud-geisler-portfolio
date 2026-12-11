import { ADMIN_ACCOUNT_ITEMS } from "@/config/admin-account-items"
import { ADMIN_NAV_GROUPS, MISSION_NAV_LABEL, isAdminNavItemActive } from "@/config/admin-nav-items"
import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"

const NAV_ITEMS = ADMIN_NAV_GROUPS.flatMap((group) => ("items" in group ? group.items : []))

export function adminPageTitleOf(pathname: string): string {
  if (isAdminNavItemActive(pathname, ADMIN_MISSIONS_PATH)) return MISSION_NAV_LABEL

  const item = NAV_ITEMS.find(({ href }) => href && isAdminNavItemActive(pathname, href))

  return (
    item?.label ??
    ADMIN_ACCOUNT_ITEMS.find(({ href }) => isAdminNavItemActive(pathname, href))?.label ??
    "Espace admin"
  )
}
