import { io } from "next/cache"
import { cookies } from "next/headers"
import { Suspense, type CSSProperties, type ReactNode } from "react"

import { ActiveRunsProvider } from "@/components/features/admin/agents/ActiveRunsProvider"
import { AgentPanelProvider } from "@/components/features/admin/agents/AgentPanelProvider"
import { PageRecordProvider } from "@/components/features/admin/detail/page-record"
import { AdminHeader } from "@/components/layout/admin/AdminHeader"
import { AdminSidebar } from "@/components/layout/admin/AdminSidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { TooltipProvider } from "@/components/ui/tooltip"
import { getCurrentUser } from "@/lib/get-current-user"
import { findActiveDevProjects } from "@/server/queries/dev-projects"
import { findActiveClientsForAdmin } from "@/server/queries/missions"

async function Shell({ children }: { children: ReactNode }) {
  // `io()` d'abord : Cache Components refuse `new Date()` tant que le rendu n'a pas quitté le prerender.
  await io()
  const [user, cookieStore, missionClients, devProjects] = await Promise.all([
    getCurrentUser(),
    cookies(),
    findActiveClientsForAdmin(new Date()),
    findActiveDevProjects(),
  ])
  const account = { name: user.name, email: user.email, image: user.image ?? null }
  // Nom en dur : importée ici, la constante SIDEBAR_COOKIE_NAME du module "use client" arriverait en référence client et non en string
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false"

  return (
    <TooltipProvider>
      <SidebarProvider
        defaultOpen={defaultOpen}
        style={{ "--sidebar-width": "13rem" } as CSSProperties}
      >
        <AdminSidebar missionClients={missionClients} devProjects={devProjects} />
        <PageRecordProvider>
          <ActiveRunsProvider>
            <AgentPanelProvider>
              <SidebarInset>
                <AdminHeader account={account} />
                {children}
              </SidebarInset>
            </AgentPanelProvider>
          </ActiveRunsProvider>
        </PageRecordProvider>
      </SidebarProvider>
    </TooltipProvider>
  )
}

function AdminShellSkeleton() {
  return (
    <div className="flex min-h-svh">
      <Skeleton className="hidden h-dvh w-52 shrink-0 rounded-none md:block" />
      <Skeleton className="h-14 flex-1 rounded-none" />
    </div>
  )
}

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AdminShellSkeleton />}>
      <Shell>{children}</Shell>
    </Suspense>
  )
}
