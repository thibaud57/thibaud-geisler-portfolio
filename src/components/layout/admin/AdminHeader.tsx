import { ActiveRunsButton } from "@/components/features/admin/agents/ActiveRunsButton"
import { AssistantButton } from "@/components/features/admin/assistant/AssistantButton"
import { AdminPageTitle } from "@/components/layout/admin/AdminPageTitle"
import { AdminUserMenu, type AdminAccount } from "@/components/layout/admin/AdminUserMenu"
import { ThemeToggle } from "@/components/layout/ThemeToggle"
import { SidebarTrigger } from "@/components/ui/sidebar"

export function AdminHeader({ account }: { account: AdminAccount }) {
  return (
    <header className="flex h-14 items-center gap-2 border-b border-border px-4">
      <SidebarTrigger />
      <AdminPageTitle />
      {/* gap-1 et non gap-2 : ces boutons font 36px, et un écart de 8px les détacherait les uns des autres. */}
      <div className="ml-auto flex items-center gap-1">
        <ActiveRunsButton />
        <AssistantButton />
        <ThemeToggle label="Changer de thème" />
        <AdminUserMenu account={account} />
      </div>
    </header>
  )
}
