import { Briefcase } from "lucide-react"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { AdminNavDisabledItem } from "@/components/layout/admin/AdminNavDisabledItem"
import { AdminNavLink } from "@/components/layout/admin/AdminNavLink"
import { AdminSidebarBrand } from "@/components/layout/admin/AdminSidebarBrand"
import { AdminSignOutButton } from "@/components/layout/admin/AdminSignOutButton"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import {
  ADMIN_NAV_GROUPS,
  NO_ACTIVE_CLIENT_LABEL,
  devProjectNavItems,
  missionNavItems,
  type AdminNavItem,
} from "@/config/admin-nav-items"
import type { ActiveDevProject } from "@/server/queries/dev-projects"
import type { MissionCompany } from "@/lib/missions/missions"
import { LABEL_CLASS } from "@/lib/typography"

function renderNavItem(item: AdminNavItem) {
  return (
    <SidebarMenuItem key={item.label}>
      {item.href ? (
        <AdminNavLink href={item.href} label={item.label} subItems={item.subItems}>
          <item.icon />
          <span>{item.label}</span>
        </AdminNavLink>
      ) : (
        <AdminNavDisabledItem label={item.label} icon={item.icon} />
      )}
    </SidebarMenuItem>
  )
}

interface Props {
  missionClients: readonly MissionCompany[]
  devProjects: readonly ActiveDevProject[]
}

export function AdminSidebar({ missionClients, devProjects }: Props) {
  const clientItems = missionNavItems(missionClients)
  const devSubItems = devProjectNavItems(devProjects)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-4 group-data-[collapsible=icon]:px-2">
        <AdminSidebarBrand />
      </SidebarHeader>
      <SidebarContent>
        {ADMIN_NAV_GROUPS.map((group) => {
          return (
            <SidebarGroup key={group.label ?? "home"}>
              {group.label ? (
                <SidebarGroupLabel className={LABEL_CLASS}>{group.label}</SidebarGroupLabel>
              ) : null}
              <SidebarGroupContent>
                <SidebarMenu>
                  {"items" in group ? (
                    group.items.map((item) =>
                      renderNavItem(item.devProjects ? { ...item, subItems: devSubItems } : item),
                    )
                  ) : (
                    <>
                      {clientItems.length > 0 ? (
                        clientItems.map((item) => (
                          <SidebarMenuItem key={item.href}>
                            <AdminNavLink
                              href={item.href}
                              label={item.label}
                              subItems={item.subItems}
                            >
                              <CompanyLogoTile logoFilename={item.logoFilename} size="sm" />
                              <span>{item.label}</span>
                            </AdminNavLink>
                          </SidebarMenuItem>
                        ))
                      ) : (
                        <SidebarMenuItem>
                          <AdminNavDisabledItem label={NO_ACTIVE_CLIENT_LABEL} icon={Briefcase} />
                        </SidebarMenuItem>
                      )}
                      {group.footerItems.map(renderNavItem)}
                    </>
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )
        })}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <AdminSignOutButton />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
